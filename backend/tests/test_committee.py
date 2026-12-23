"""모의 채용위원회: 자소서 조건, 이름 가리기, 서류와 면접을 합친 순위, 조건을 바꾼 재심사."""

import json
import re

import pytest

import app.jobs.committee as committee
import app.jobs.committee_routes as committee_routes
from app.jobs.committee import LEVEL_COUNTS, POOL, DraftDebate, DraftPool, DraftScores, rank_of
from app.jobs.store import get_store
from app.schemas import (Analysis, Card, CardSource, Documents, EssayQuestion, Interview, InterviewReport, Plan, Posting,
                         Requirement, SavedPosting, Spec, Writing)

A = {"X-User-Id": "00000000-0000-4000-8000-00000000000a"}
USER = A["X-User-Id"]
BASE = "/api/saved/a/committee"


def saved(analyzed=True) -> SavedPosting:
    posting = Posting(id="a", type="job", org="누리페이", title="백엔드", deadline=None, tags=[], url=None, apply_url=None,
                      source="테스트", details={})
    return SavedPosting(posting=posting, saved_at="2027-01-01", analysis=Analysis(
        summary="", basis="original", score=None, essay_questions=[], schedule=[],
        requirements=[Requirement(text=t, kind="required", status="gap", evidence=[]) for t in ("Docker", "AWS")]) if analyzed else None)


def interviewed(score: int | None) -> Documents:
    report = InterviewReport(score=score, summary="", strengths=[], improvements=[]) if score is not None else None
    return Documents(essays={"동기": Writing(text="세종대 김세종입니다", note="", evidence=[])}, interview=Interview(id="i", turns=[], report=report))


def application(skill: str) -> dict:
    return {"background": "컴퓨터공학 4학년", "skills": [skill], "projects": [], "experiences": [], "certificates": [], "essays": ["글"], "tagline": "비밀소개"}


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
    store.put_documents(USER, "a", interviewed(70))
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
            numbers = [p["번호"] for p in json.loads(re.search(r"만들 지원자: (.*)", prompt)[1])]
            made = [{"number": n, **application("남")} for n in numbers]
            if "번째 요청" not in prompt:  # 처음에는 한 명을 빠뜨리고, 한 명은 자소서 답을 빠뜨린다
                made = made[1:]
                made[0]["essays"] = []
            return DraftPool.model_validate({"applicants": made})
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


def final(client, ranking, effects=()) -> dict:
    r = client.post(f"{BASE}/final", json={"ranking": ranking, "effects": list(effects), "interview_id": "i"}, headers=A)
    assert r.status_code == 200, r.text
    return r.json()


def test_ranks_blind_applications_by_average(client, llm):
    v = run(client)
    assert not any(w in p for p in llm for w in ("김세종", "세종대", "me.example", "010-1234", "장애", "비밀소개", "강하람"))
    assert any("알리미" in p and "산학협력" in p for p in llm)
    assert len(v["ranking"]) == POOL + 1 and sum(r["me"] for r in v["ranking"]) == 1
    assert len({r["alias"] for r in v["ranking"]}) == POOL + 1 and v["questions"] == ["동기"]
    averages = [r["average"] for r in v["ranking"]]
    assert averages == sorted(averages, reverse=True)
    me = next(r for r in v["ranking"] if r["me"])
    assert me["average"] == 40 and me["rank"] == rank_of(40, [r["average"] for r in v["ranking"] if not r["me"]])
    assert [t["judge"] for t in v["debate"] if t["number"] == me["number"]] == ["skeptic", "lead", "hr", "skeptic"]
    assert all(t["number"] != 999 for t in v["debate"])


def test_needs_every_essay(client, llm):
    pool = client.post(f"{BASE}/pool", headers=A).json()
    docs = interviewed(70)
    docs.questions = [EssayQuestion(id="1", text="동기"), EssayQuestion(id="2", text="협업")]
    get_store().put_documents(USER, "a", docs)
    assert client.post(f"{BASE}/pool", headers=A).status_code == 409
    assert client.post(f"{BASE}/judge", json={"applicants": pool}, headers=A).status_code == 409
    docs.essays["협업"] = Writing(text="답", note="", evidence=[])
    get_store().put_documents(USER, "a", docs)
    assert client.post(f"{BASE}/judge", json={"applicants": pool}, headers=A).status_code == 409  # 지원자를 만든 뒤 문항이 늘었다
    get_store().put_documents(USER, "a", Documents())
    assert client.post(f"{BASE}/pool", headers=A).status_code == 409


def test_profiles_differ_by_posting_type():
    assert all(sum(n) == POOL for n in LEVEL_COUNTS.values()) and len(set(committee.ALIASES)) == POOL
    plan = committee.profiles(saved())
    assert sum(p["수준"] == committee.LEVELS["상"] for p in plan) == LEVEL_COUNTS["job"][0]
    assert len({p["유형"] for p in plan}) == len(committee.TRAITS)
    assert all(p["가장 자신 있는 요건"] != p["가장 부족한 요건"] for p in plan)


def test_final_ranking_adds_interview(client, llm):
    v = run(client)
    get_store().put_documents(USER, "a", interviewed(None))
    assert client.post(f"{BASE}/final", json={"ranking": v["ranking"], "interview_id": "i"}, headers=A).status_code == 409  # 면접이 끝나지 않았다
    docs = interviewed(70)
    docs.interviews.append(docs.interviews[0].model_copy(update={"id": "later", "report": InterviewReport(score=90, summary="", strengths=[], improvements=[])}))
    get_store().put_documents(USER, "a", docs)  # 가장 최근 것이 아니라 고른 기록의 점수를 쓴다
    ranking = final(client, v["ranking"])["ranking"]
    me = next(r for r in ranking if r["me"])
    assert (me["interview"], me["total"]) == (70, 58)  # 40*0.4 + 70*0.6
    assert me["final_rank"] == rank_of(58, [r["total"] for r in ranking])
    for r in ranking:
        if not r["me"]:
            assert 30 <= r["interview"] <= 95
            assert abs(r["interview"] - min(max(r["average"], 30), 95)) <= 10.5
    assert [r["total"] for r in ranking] == sorted((r["total"] for r in ranking), reverse=True)


def test_retaking_the_interview_keeps_the_others(client, llm):
    first = final(client, run(client)["ranking"])["ranking"]
    get_store().put_documents(USER, "a", interviewed(95))
    second = final(client, first)["ranking"]
    scores = [{r["alias"]: r["interview"] for r in ranking if not r["me"]} for ranking in (first, second)]
    assert scores[0] == scores[1]
    ranks = [next(r["final_rank"] for r in ranking if r["me"]) for ranking in (first, second)]
    assert ranks[1] < ranks[0]
    second[0]["interview"] = None  # 일부만 면접 점수가 있으면 거절한다
    assert client.post(f"{BASE}/final", json={"ranking": second, "interview_id": "i"}, headers=A).status_code == 422


def test_what_if_counts_only_the_difference_and_sorts_by_hours(client, llm):
    v = run(client)
    effects = client.post(f"{BASE}/what-if", json={"ranking": v["ranking"]}, headers=A).json()
    assert effects[0]["title"] == "Docker 익히기"
    others = [r["average"] for r in v["ranking"] if not r["me"]]
    assert effects[0]["rank"] == effects[0]["best"] == effects[0]["worst"] == rank_of(60, others) < effects[0]["rank_before"]
    assert effects[0]["final_rank"] is None  # 면접을 보지 않으면 서류 순위만 있다
    calls = len(llm)
    done = final(client, v["ranking"], effects)
    assert len(llm) == calls  # 면접 뒤에는 LLM 없이 다시 계산한다
    totals = [r["total"] for r in done["ranking"] if not r["me"]]
    docker = done["effects"][0]
    assert docker["final_rank"] == rank_of(66, totals) <= docker["final_before"]  # 60*0.4 + 70*0.6
    again = client.post(f"{BASE}/what-if", json={"ranking": done["ranking"]}, headers=A).json()
    assert again == done["effects"]  # 면접 뒤에 시험해도 결과가 같다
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
