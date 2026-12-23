"""모의 채용위원회 데모(예시 스펙, 예시 A사)를 실제 LLM으로 돌려 fixtures/demo_cache 에 녹화한다 (과금됨).

실행: backend/ 에서  .venv/Scripts/python scripts/record_committee_demo.py
예시 A사 등록과 일정은 record_transfer_demo.py 의 녹화본을 재생하고, 위원회 단계만 새로 녹화한다.
committee.py의 프롬프트를 바꾸면 다시 실행한 뒤 make_e2e_cache.py를 실행한다.
"""

import json
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)  # .env 를 읽기 위해
os.environ.update(DEMO_MODE="replay", SUPABASE_URL="", SUPABASE_SECRET_KEY="")  # 실제 DB에는 쓰지 않는다
sys.path.insert(0, str(ROOT))
sys.stdout.reconfigure(encoding="utf-8")

from fastapi.testclient import TestClient  # noqa: E402

from app.auth import current_user  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.jobs.store import get_store  # noqa: E402
from app.main import app  # noqa: E402

CUSTOM = {"title": "Docker를 배웠다면?", "hours": 8}  # 시연에서 똑같이 입력해야 재생된다
demo = json.loads((ROOT.parent / "frontend/src/lib/demo.json").read_text(encoding="utf-8"))
assert get_store().kind == "memory"
app.dependency_overrides[current_user] = lambda: "00000000-0000-4000-8000-00000000000a"


def call(method: str, path: str, body: dict | None = None):
    start = time.time()
    r = client.request(method, path, json=body)
    assert r.is_success, (path, r.status_code, r.text)
    print(f"-- {path.rsplit('/', 1)[-1]} {time.time() - start:.1f}초")
    return r.json()


def show(effects: list[dict]):
    for e in effects:
        print(f"  {e['title']} {e['hours']}h: {e['rank_before']}위 -> {e['rank']}위 ({e['best']}~{e['worst']}), {e['score_change']:+}점. {e['reason']}")


with TestClient(app) as client:
    call("PUT", "/api/spec", demo["spec"])
    pid = call("POST", "/api/saved/import", {"text": demo["postings"][0]["text"], "url": None})["posting"]["id"]
    call("POST", f"/api/saved/{pid}/analyze", {"text": None})
    call("POST", "/api/plan/sync")
    os.environ["DEMO_MODE"] = "record"
    get_settings.cache_clear()
    base = f"/api/saved/{pid}/committee"
    pool = call("POST", f"{base}/pool")
    verdict = call("POST", f"{base}/judge", {"applicants": pool})
    for r in verdict["ranking"]:
        print(f"  {r['rank']}위 {'(나)' if r['me'] else ''} {r['average']} {r['scores']} {r['application']['skills'][:5]}")
    for t in verdict["debate"]:
        print(f"  {t['judge']} -> {t['number']}번 ({t['before']}->{t['after']}): {t['text']}")
    show(call("POST", f"{base}/what-if", {"ranking": verdict["ranking"], "custom": None}))
    show(call("POST", f"{base}/what-if", {"ranking": verdict["ranking"], "custom": CUSTOM}))
