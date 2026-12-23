"""Playwright E2E용 재생 녹화본(fixtures/e2e_cache)을 가짜 Claude로 생성한다.

실행: python scripts/make_e2e_cache.py   (backend/ 에서)
E2E 시나리오 문구를 바꾸면 이 스크립트도 같이 고쳐서 다시 실행할 것.
"""

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT.parent / "fixtures" / "e2e_cache"
os.environ["DEMO_MODE"] = "record"
os.environ["DEMO_CACHE_DIR"] = str(CACHE)
sys.path[:0] = [str(ROOT), str(ROOT / "tests")]

from fastapi.testclient import TestClient  # noqa: E402

import app.agent.loop as loop  # noqa: E402
from app.main import app  # noqa: E402
from conftest import FakeClaude, sse, text, tool_use, turn  # noqa: E402

MESSAGE = "휴학 신청서 작성해서 제출해줘"  # frontend/e2e/agent.spec.ts 와 동일해야 함

for f in CACHE.glob("*.json"):
    f.unlink()

fake = FakeClaude([
    turn(text("학생 정보를 확인하고 신청서를 작성할게요."),
         tool_use("t1", "get_profile", {}),
         tool_use("t2", "submit_document", {"title": "일반휴학 신청서", "content": "김세종 / 컴퓨터공학과 3학년"})),
    turn(text("휴학 신청서 제출이 완료됐어요.")),
])
loop.get_client = lambda: fake
client = TestClient(app)
sid = sse(client, "/api/agent/run", {"message": MESSAGE})[-1]["session_id"]
sse(client, "/api/agent/approve", {"session_id": sid, "approved": True})
print("written:", sorted(p.name for p in CACHE.glob("*.json")))
