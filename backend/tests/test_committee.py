"""모의 채용위원회: 이름 가리기, 순위 계산, 조건을 바꾼 재심사."""

import json
import re

import pytest

import app.jobs.committee as committee
import app.jobs.committee_routes as committee_routes
from app.jobs.committee import POOL, DraftDebate, DraftPool, DraftScores, rank_of
from app.jobs.store import get_store
from app.schemas import (Analysis, Card, CardSource, Documents, Plan, Posting, Requirement, SavedPosting, Spec, Writing)

A = {"X-User-Id": "00000000-0000-4000-8000-00000000000a"}
USER = A["X-User-Id"]
BASE = "/api/saved/a/committee"


def saved(analyzed=True) -> SavedPosting:
    posting = Posting(id="a", type="job", org="누리페이", title="백엔드", deadline=None, tags=[], url=None, apply_url=None,
                      source="테스트", details={})
    return SavedPosting(posting=posting, saved_at="2027-01-01", analysis=Analysis(
        summary="", basis="original", score=None, essay_questions=[], schedule=[],
        requirements=[Requirement(text=t, kind="required", status="gap", evidence=[]) for t in ("Docker", "AWS")]) if analyzed else None)


def application(skill: str) -> dict:
    return {"background": "컴퓨터공학 4학년", "skills": [skill], "projects": [], "experiences": [], "certificates": [], "essay": "글"}


@pytest.fixture(autouse=True)
def isolated(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "")
    get_store.cache_clear()
    store = get_store()
    store.put_spec(USER, Spec.model_validate({
        "name": "김세종", "phone": "010-1234-5678", "disability": "대상", "skills": ["나의기술"], "links": ["https://me.example"],
        "universities": [{"name": "세종대", "major": "컴퓨터공학", "start": None, "end": None, "status": "재학", "gpa": None, "gpa_max": None}],
        "careers": [{"employment": "인턴", "company": "가온소프트", "department": None, "start": "2026-07-01", "end": None, "position": None,
                     "duties": "세종대 산학협력 과제에서 API 개발"}],
        "portfolio": {"filename": "p.pdf", "size": 1, "uploaded_at": "2026-12-24", "text": "김세종의 알리미\nhttps://me.example/app"}}))
    store.put_saved(USER, saved())
    store.put_documents(USER, "a", Documents(essays={"동기": Writing(text="세종대 김세종입니다", note="", evidence=[])}))
    store.put_plan(USER, Plan(cards=[
        Card(id="docker", kind="study", title="Docker 익히기", hours=8, steps=[], sources=[CardSource(posting_id="a", text="Docker")]),
        Card(id="aws", kind="study", title="AWS 익히기", hours=40, steps=[], sources=[CardSource(posting_id="a", text="AWS")])]))
    yield
    get_store.cache_clear()


@pytest.fixture
def llm(monkeypatch):
    """지원자 n의 점수는 n*3. 내 점수는 40이고, 재심사에서는 Docker가 20점, 나머지는 0점을 더한다."""
    prompts = []

    async def generate(prompt, schema, system=None):
        prompts.append(prompt)
        if schema is DraftPool:
            count = int(re.search(r"지원자 (\d+)명", prompt)[1])
            # 처음에는 한 명 모자라게 만든다
            made = count if "번째 요청" in prompt else count - 1
            return DraftPool.model_validate({"applicants": [application("남") for _ in range(made)]})
        if schema is DraftDebate:
            topics = json.loads(re.search(r"토론할 지원자: (.*)", prompt)[1])
            return DraftDebate.model_validate({"turns": [
                {"number": t["번호"], "text": "발언", "score": list(t["지금 점수"].values())[0]} for t in topics] + [
                {"number": 999, "text": "없는 지원자", "score": 100}]})
        again = "심사할 지원서" in prompt
        items = json.loads(re.search(r"심사할 지원서: (.*)" if again else r"지원서: (.*)", prompt)[1])

        def score(a):
            if again:  # 회차마다 전체 점수가 흔들려도 차이는 같다
                return 50 + int(prompt[0]) * 5 + (20 if "Docker" in str(a) else 0)
            return 40 if a["skills"] == ["나의기술"] else a["번호"] * 3
        return DraftScores.model_validate({"scores": [{"number": a["번호"], "score": score(a), "reason": "이유"} for a in items]})
    monkeypatch.setattr(committee, "generate_structured", generate)

    async def no_sync(user):
        return None
    monkeypatch.setattr(committee_routes, "sync_plan", no_sync)
    return prompts


def run(client):
    pool = client.post(f"{BASE}/pool", headers=A).json()
    assert len(pool) == POOL
    r = client.post(f"{BASE}/judge", json={"applicants": pool}, headers=A)
    assert r.status_code == 200, r.text
    return r.json()


def test_ranks_blind_applications_by_average(client, llm):
    v = run(client)
    assert not any(w in p for p in llm for w in ("김세종", "세종대", "me.example", "010-1234", "장애"))
    assert any("알리미" in p and "산학협력" in p for p in llm)
    assert len(v["ranking"]) == POOL + 1 and sum(r["me"] for r in v["ranking"]) == 1
    averages = [r["average"] for r in v["ranking"]]
    assert averages == sorted(averages, reverse=True)
    me = next(r for r in v["ranking"] if r["me"])
    assert me["average"] == 40 and me["rank"] == rank_of(40, [r["average"] for r in v["ranking"] if not r["me"]])
    assert [t["judge"] for t in v["debate"] if t["number"] == me["number"]] == ["skeptic", "lead", "hr", "skeptic"]
    assert all(t["number"] != 999 for t in v["debate"])


def test_what_if_counts_only_the_difference_and_sorts_by_hours(client, llm):
    v = run(client)
    effects = client.post(f"{BASE}/what-if", json={"ranking": v["ranking"]}, headers=A).json()
    assert effects[0]["title"] == "Docker 익히기"
    others = [r["average"] for r in v["ranking"] if not r["me"]]
    assert effects[0]["rank"] == effects[0]["best"] == effects[0]["worst"] == rank_of(60, others) < effects[0]["rank_before"]
    aws = next(e for e in effects if e["title"] == "AWS 익히기")
    assert (aws["rank"], aws["score_change"]) == (aws["rank_before"], 0)  # 점수가 흔들려도 순위는 오르지 않는다


def test_custom_condition(client, llm):
    v = run(client)
    body = {"ranking": v["ranking"], "custom": {"title": "Docker를 배웠다면?", "hours": 8}}
    effects = client.post(f"{BASE}/what-if", json=body, headers=A).json()
    assert [e["title"] for e in effects] == ["Docker를 배웠다면?"] and effects[0]["score_change"] == 20
    body["custom"]["hours"] = 0
    assert client.post(f"{BASE}/what-if", json=body, headers=A).status_code == 422


def test_needs_analysis_and_a_valid_ranking(client, llm):
    v = run(client)
    for r in v["ranking"]:
        r["me"] = False
    assert client.post(f"{BASE}/what-if", json={"ranking": v["ranking"]}, headers=A).status_code == 422
    get_store().put_saved(USER, saved(analyzed=False))
    assert client.post(f"{BASE}/pool", headers=A).status_code == 409
    assert client.post("/api/saved/none/committee/pool", headers=A).status_code == 404
