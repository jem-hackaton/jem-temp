"""환승 데모(예시 A사, B사)를 실제 LLM으로 돌려 fixtures/demo_cache 에 녹화한다 (과금됨, 몇 센트 수준).

실행: backend/ 에서  .venv/Scripts/python scripts/record_transfer_demo.py
입력은 frontend/src/lib/demo.json (화면의 예시 버튼과 같은 글)이다. 문구나 프롬프트를 바꾸면 다시 실행한다.
A사 카드 중 DONE에 해당하는 3개를 끝낸 상태로 녹화하므로, 시연에서도 같은 카드를 끝내야 한다.
"""

import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)  # .env 를 읽기 위해
os.environ.update(DEMO_MODE="record", SUPABASE_URL="", SUPABASE_SECRET_KEY="")  # 실제 DB에는 쓰지 않는다
sys.path.insert(0, str(ROOT))

from fastapi.testclient import TestClient  # noqa: E402

from app.auth import current_user  # noqa: E402
from app.jobs.store import get_store  # noqa: E402
from app.main import app  # noqa: E402

DONE = ("Docker", "AWS", "협업")  # frontend/e2e/transfer.spec.ts 와 같아야 한다
demo = json.loads((ROOT.parent / "frontend/src/lib/demo.json").read_text(encoding="utf-8"))
assert get_store().kind == "memory"
app.dependency_overrides[current_user] = lambda: "00000000-0000-4000-8000-00000000000a"


def call(method: str, path: str, body: dict | None = None):
    r = client.request(method, path, json=body)
    assert r.is_success, (path, r.status_code, r.text)
    return r.json()


def show(title: str, view: dict):
    print(f"\n== {title}")
    for c in view["cards"]:
        offer = c["reuse"] and f"  <- {c['reuse']['match']}: {c['reuse']['title']} {c['reuse']['hours']}h / {c['reuse']['reason']}"
        print(f"  [{c['status']}] {c['kind']} {c['title']} {c['hours']}h ~{c['due']} {[x['text'] for x in c['sources']]}{offer or ''}")


def register(text: str) -> tuple[str, dict]:
    posting = call("POST", "/api/saved/import", {"text": text, "url": None})["posting"]
    call("POST", f"/api/saved/{posting['id']}/analyze", {"text": None})
    view = call("POST", "/api/plan/sync")
    show(f"{posting['org']} 등록 (마감 {posting['deadline']})", view)
    return posting["id"], view


with TestClient(app) as client:
    call("PUT", "/api/spec", call("POST", "/api/spec/parse", {"text": demo["spec"]}))
    a, view = register(demo["postings"][0]["text"])
    done = [c for c in view["cards"] if c["sources"] and any(w in x["text"] for w in DONE for x in c["sources"])]
    assert len(done) == len(DONE), "끝낼 카드 3개를 찾지 못했다"
    for c in done:
        call("PATCH", f"/api/plan/cards/{c['id']}", {"status": "done"})
    b, view = register(demo["postings"][1]["text"])
    for c in view["cards"]:
        if c["reuse"]:
            view = call("POST", f"/api/plan/cards/{c['id']}/reuse", {"apply": True})
    call("PATCH", f"/api/saved/{a}", {"rejected": True})
    view = call("POST", "/api/plan/transfer", {"from_id": a, "to_id": b})
    show("환승 후 일정", view)
