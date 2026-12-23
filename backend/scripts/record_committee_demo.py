"""모의 채용위원회 데모(예시 스펙, 예시 A사)를 실제 LLM으로 돌려 fixtures/demo_cache 에 녹화한다 (과금됨).

실행: backend/ 에서  .venv/Scripts/python scripts/record_committee_demo.py
예시 A사 등록과 일정은 record_transfer_demo.py 의 녹화본을 재생하고, 자소서 초안, 면접, 위원회 단계만 새로 녹화한다.
시연에서는 QUESTIONS를 똑같이 추가하고 메모 없이 초안을 쓴다. 말로 답하는 면접은 문장이 매번 달라 재생할 수 없다.
committee.py의 프롬프트를 바꾸면 다시 실행한 뒤 make_e2e_cache.py를 실행한다.
"""

import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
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
QUESTIONS = [{"text": "누리페이에 지원한 동기를 써 주세요.", "limit": 500}, {"text": "팀에서 의견이 달랐을 때 협업한 경험을 써 주세요.", "limit": 700}]
ANSWER = ("학식 알리미에서 메뉴 조회가 800밀리초로 느려서, 자주 읽고 하루에 한 번 바뀌는 데이터라는 점을 보고 Redis 캐시를 넣었습니다. "
          "제가 백엔드를 맡아 캐시를 적용했고 120밀리초로 줄였습니다. 만료 시간은 메뉴가 바뀌는 자정에 맞췄습니다.")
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
        print(f"  {e['title']} {e['hours']}h: {e['rank_before']}위 -> {e['rank']}위 ({e['best']}~{e['worst']}), 최종 {e['final_before']}위 -> {e['final_rank']}위, {e['score_change']:+}점. {e['reason']}")


with TestClient(app) as client:
    call("PUT", "/api/spec", demo["spec"])
    pid = call("POST", "/api/saved/import", {"text": demo["postings"][0]["text"], "url": None})["posting"]["id"]
    call("POST", f"/api/saved/{pid}/analyze", {"text": None})
    call("POST", "/api/plan/sync")
    os.environ["DEMO_MODE"] = "record"
    get_settings.cache_clear()
    base = f"/api/saved/{pid}/committee"
    for q in QUESTIONS:
        call("POST", f"/api/saved/{pid}/questions", q)

    def draft(q: dict):
        return call("POST", f"/api/saved/{pid}/documents", {"question": q["text"], "action": "draft", "text": "", "note": ""})

    def interview() -> dict:
        path = f"/api/saved/{pid}/interview"
        now = call("POST", path, {"action": "start"})
        while not now["report"]:
            now = call("POST", path, {"action": "answer", "answer": ANSWER})
        return now

    def papers() -> dict:
        pool = call("POST", f"{base}/pool")
        return call("POST", f"{base}/judge", {"applicants": pool})

    for q in QUESTIONS:  # 쓴 순서가 면접 녹화 키에 들어가므로 차례로 쓴다
        draft(q)
    with ThreadPoolExecutor() as threads:  # 빨리 끝나게 면접과 서류 심사를 함께 녹화한다
        report, verdict = threads.submit(interview), threads.submit(papers)
        interviewed = report.result()
        print("면접", interviewed["report"]["score"], interviewed["report"]["summary"])
        verdict = verdict.result()
        bodies = [{"ranking": verdict["ranking"], "custom": c} for c in (None, CUSTOM)]
        effects = [e for found in threads.map(lambda b: call("POST", f"{base}/what-if", b), bodies) for e in found]
        # 마감까지 쓸 수 있는 시간이 남은 준비를 모두 합친 것보다 길면 늘 같은 조합을 시험해 재생된다
        found = call("POST", f"{base}/combo", {"ranking": verdict["ranking"], "effects": effects})
        print("먼저 할 일", json.dumps(call("GET", "/api/plan")["focus"], ensure_ascii=False, indent=1))
        result = call("POST", f"{base}/final", {"ranking": verdict["ranking"], "interview_id": interviewed["id"], "effects": found})
        ranking = result["ranking"]
        for r in ranking:
            print(f"  최종 {r['final_rank']}위(서류 {r['rank']}위) {r['alias'] or '(나)'} {r['total']} = 서류 {r['average']} {r['scores']}, 면접 {r['interview']}. {r['tagline']}")
        for r in [next(r for r in ranking if r["me"]), ranking[0], ranking[-1]]:
            print(json.dumps(r["application"], ensure_ascii=False, indent=1))
        for t in verdict["debate"]:
            print(f"  {t['judge']} -> {t['number']}번 ({t['before']}->{t['after']}): {t['text']}")
        show(result["effects"])
