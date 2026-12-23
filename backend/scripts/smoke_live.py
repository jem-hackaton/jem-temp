"""실제 LLM API(LLM_PROVIDER로 고른 제공사)로 에이전트 흐름을 한 번 돌려 보는 스모크 테스트 (과금됨, 몇 센트 수준).

실행: backend/ 에서  .venv/Scripts/python scripts/smoke_live.py   (macOS: .venv/bin/python)
필요: backend/.env 의 LLM_PROVIDER 와 그 제공사 키 (OPENAI_API_KEY 또는 ANTHROPIC_API_KEY).  CI와 pytest에서는 돌지 않는다.

확인하는 것
1. 도구 호출 → 승인 요청 → 승인 → 완료 (도구 정의 / 응답 재전송 포함 실제 요청이 400 없이 가는지)
2. 같은 session_id 로 후속 질문을 하면 앞 대화를 기억하는지
3. generate_structured() 가 Pydantic 모델로 돌아오는지
"""

import asyncio
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)  # .env 를 읽기 위해
os.environ["DEMO_MODE"] = "off"
sys.path.insert(0, str(ROOT))

from fastapi.testclient import TestClient  # noqa: E402
from pydantic import BaseModel  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.llm.client import generate_structured, get_client, get_openai_client  # noqa: E402
from app.auth import current_user  # noqa: E402
from app.main import app  # noqa: E402

app.dependency_overrides[current_user] = lambda: "00000000-0000-4000-8000-00000000000a"  # 로그인 확인은 건너뛴다
client = TestClient(app)
client.__enter__()  # 요청마다 이벤트 루프가 새로 생기지 않게 (캐시된 API 클라이언트가 이전 루프에 묶임)
failures: list[str] = []


def stream(path: str, body: dict) -> list[dict]:
    import json
    events = []
    with client.stream("POST", path, json=body) as r:
        for line in r.iter_lines():
            if line.startswith("data:"):
                ev = json.loads(line[5:])
                events.append(ev)
                if ev["type"] == "step":
                    print(f"  · {ev['label']} [{ev['status']}]")
                elif ev["type"] in ("error", "notice", "approval_request"):
                    print(f"  ! {ev['type']}: {ev.get('message') or ev.get('title')}")
    text = "".join(e["delta"] for e in events if e["type"] == "text")
    if text:
        print(f"  > {text.strip()[:200]}")
    return events


def check(cond: bool, what: str) -> None:
    print(("  ✅ " if cond else "  ❌ ") + what)
    if not cond:
        failures.append(what)


_s = get_settings()
print("제공사:", _s.llm_provider, _s.openai_model if _s.llm_provider == "openai" else _s.claude_model)
print("1) 도구 + 승인 흐름")
ev = stream("/api/agent/run", {"message": "내 정보 확인해서 휴학 신청서 작성하고 바로 제출해줘. 일반휴학 1학기, 사유는 개인 사정, 보호자 동의 완료. 더 묻지 말고 제출 도구를 호출해."})
types = [e["type"] for e in ev]
check("error" not in types, "에러 없이 진행")
check(any(e["type"] == "step" and e["step_id"] != "" and not e["step_id"].startswith("think") for e in ev), "도구를 1개 이상 호출")
approval = next((e for e in ev if e["type"] == "approval_request"), None)
check(approval is not None, "제출 전에 승인 요청")
sid = next(e["session_id"] for e in ev if e["type"] == "session")
if approval:
    ev = stream("/api/agent/approve", {"session_id": sid, "approved": True})
    check([e["type"] for e in ev][-1:] == ["done"], "승인 후 done 으로 끝남")

print("2) 같은 세션 후속 질문")
ev = stream("/api/agent/run", {"message": "방금 제출한 문서의 제목이 뭐였지? 제목만 답해.", "session_id": sid})
answer = "".join(e["delta"] for e in ev if e["type"] == "text")
check("error" not in [e["type"] for e in ev] and "notice" not in [e["type"] for e in ev], "같은 세션으로 이어짐")
check("휴학" in answer, "앞 대화(제출한 문서)를 기억")


class Summary(BaseModel):
    category: str
    one_line: str


print("3) generate_structured")
client.__exit__(None, None, None)
get_client.cache_clear()
get_openai_client.cache_clear()  # asyncio.run 은 새 루프라 클라이언트도 새로 만든다
try:
    out = asyncio.run(generate_structured("다음을 분류하고 한 줄 요약해: 식당 대기줄이 길어서 점심을 못 먹었다.", Summary))
    print(f"  > {out}")
    check(isinstance(out, Summary) and bool(out.one_line), "Pydantic 모델로 반환")
except Exception as e:  # noqa: BLE001
    print(f"  ! {type(e).__name__}: {e}")
    check(False, "Pydantic 모델로 반환")

print("\n결과:", "모두 통과" if not failures else f"실패 {len(failures)}건 → {failures}")
sys.exit(1 if failures else 0)
