"""기록을 이어서 찾은 것: 효과가 큰 준비, 안 쓴 경험, 불합격에서 반복된 부족."""

import re

import pytest

import app.jobs.insights as insights
import app.jobs.interview as interview
import app.jobs.plan as plan
from app.jobs.store import get_store
from app.schemas import (Analysis, Card, CardSource, Documents, Evidence, Plan, Posting, Project, Requirement,
                         SavedPosting, Spec, Writing)

A = {"X-User-Id": "00000000-0000-4000-8000-00000000000a"}
USER = A["X-User-Id"]
APP = "프로젝트: 학식 알리미 (팀장), Java"


def req(text, status="gap", evidence=()):
    return Requirement(text=text, kind="required", status=status, evidence=list(evidence))


def saved(id, *requirements, deadline="2027-01-20") -> SavedPosting:
    return SavedPosting(saved_at="2027-01-01", posting=Posting(
        id=id, type="job", org=None, title=f"공고 {id}", deadline=deadline, tags=[], url=None, apply_url=None, source="", details={}),
        analysis=Analysis(summary="", basis="original", score=None, essay_questions=["동기"], schedule=[], requirements=list(requirements)))


def card(id, *sources, **kw) -> Card:
    return Card(**{"id": id, "kind": "study", "title": id, "hours": 8, "steps": [], **kw},
                sources=[CardSource(posting_id=p, text=t) for p, t in sources])


@pytest.fixture(autouse=True)
def store(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "")
    for module in (plan, insights):
        monkeypatch.setattr(module, "today", lambda: "2027-01-01")
    get_store.cache_clear()
    s = get_store()
    s.put_saved(USER, saved("a", req("SQL"), req("Docker"), req("Java", "met", [APP])))
    s.put_saved(USER, saved("b", req("DB 활용"), req("협업", "met", ["활동: 봉사 동아리"]), req("Git", "met", ["기술: Git"])))
    s.put_plan(USER, Plan(cards=[card("sql", ("a", "SQL"), ("b", "DB 활용")), card("docker", ("a", "Docker"), hours=2)]))
    s.put_spec(USER, Spec(name=None, school=None, major=None, grade=None, gpa=None, desired_roles=[], skills=[], experiences=["봉사 동아리"],
                          projects=[Project(name="학식 알리미", role="팀장", stack=["Java"], outcomes=[])], certificates=[], awards=[],
                          languages=[], links=[]))
    yield s
    get_store.cache_clear()


def get(client):
    return client.get("/api/insights", headers=A).json()


def record(client, id, **body):
    return client.put(f"/api/saved/{id}/record", json=body, headers=A)


def test_lever_counts_postings_and_score_gain(client, store):
    first, second = get(client)["levers"]
    assert first["title"] == "sql" and second["title"] == "docker"
    assert {(g["posting"], g["before"], g["after"]) for g in first["gains"]} == {("공고 a", 33, 67), ("공고 b", 67, 100)}
    client.patch("/api/plan/cards/submit:b", json={"status": "done"}, headers=A)  # 이미 낸 공고는 세지 않는다
    assert [len(x["gains"]) for x in get(client)["levers"]] == [1, 1]
    client.patch("/api/plan/cards/sql", json={"status": "done"}, headers=A)
    assert [x["title"] for x in get(client)["levers"]] == ["docker"]


def test_experiences_show_unused_first(client, store):
    assert get(client)["experiences"] == []  # 쓴 자소서가 없으면 전부 안 쓴 경험이라 알릴 것이 없다
    store.put_documents(USER, "a", Documents(essays={"동기": Writing(text="만들었습니다.", evidence=[
        Evidence(sentence="만들었습니다.", sources=[APP]), Evidence(sentence="지운 문장", sources=["활동: 봉사 동아리"])])}))
    unused, used = get(client)["experiences"]
    assert (unused["name"], unused["used_in"]) == ("봉사 동아리", [])
    assert unused["fits"] == [{"posting_id": "b", "posting": "공고 b", "requirement": "협업"}]
    assert (used["name"], used["used_in"], used["fits"]) == ("학식 알리미", ["공고 a"], [])
    record(client, "b", essay="봉사 동아리에서 배웠습니다.")  # 다른 곳에서 써서 낸 자소서도 센다
    assert next(e for e in get(client)["experiences"] if e["name"] == "봉사 동아리")["used_in"] == ["공고 b"]


def test_repeated_gap_in_failed_postings(client, store, monkeypatch):
    store.put_saved(USER, saved("x", req("데이터베이스"), deadline="2026-12-01"))
    assert record(client, "x", result="failed", stage="document").json()["rejected"]
    record(client, "b", result="failed", stage="interview", interview_questions=[" 인덱스란? ", ""])

    async def generate(prompt, schema, system=None):
        assert prompt.count("자소서 문항") == 1  # 불합격한 공고의 문항은 카드로 만들지 않는다
        item = re.search(r'"id": "(I\d+)", "종류": "부족한 요건", "내용": "데이터베이스"', prompt)[1]
        return schema.model_validate({"tasks": [{"existing_id": "C0", "title": "", "kind": "study", "item_ids": [item], "hours": 4,
                                                 "steps": [], "exam": None}]})
    monkeypatch.setattr(plan, "generate_structured", generate)
    client.post("/api/plan/sync", headers=A)
    r = get(client)
    assert r["patterns"][0]["title"] == "sql" and set(r["patterns"][0]["failed"]) == {"공고 x", "공고 b"}
    assert r["patterns"][0]["active"] == ["공고 a"]
    assert {(f["stage"], f["count"]) for f in r["failures"]} == {("document", 1), ("interview", 1)}
    # 불합격한 뒤에 이은 요건은 준비 시간으로 세지 않는다
    client.patch("/api/plan/cards/sql", json={"status": "done"}, headers=A)
    assert client.get("/api/saved/x/recycle", headers=A).json()["spent_hours"] == 0
    assert client.get("/api/saved/b/recycle", headers=A).json()["spent_hours"] == 8
    sql = next(c for c in client.get("/api/plan", headers=A).json()["cards"] if c["id"] == "sql")
    assert set(sql["posting_ids"]) == {"a", "b"} and sql["saved_hours"] == 8
    # 불합격을 취소하면 다시 준비할 공고가 된다
    s = client.patch("/api/saved/x", json={"rejected": False}, headers=A).json()
    assert s["record"]["result"] is None and s["record"]["stage"] == "document"
    sql = next(c for c in client.get("/api/plan", headers=A).json()["cards"] if c["id"] == "sql")
    assert set(sql["posting_ids"]) == {"a", "b", "x"}


def test_past_interview_questions_reach_the_next_interview(client, store, monkeypatch):
    assert record(client, "b", interview_questions=[" 인덱스란? ", ""]).json()["record"]["interview_questions"] == ["인덱스란?"]
    prompts = []

    async def generate(prompt, schema, system=None):
        prompts.append(prompt)
        return schema.model_validate({"questions": [{"kind": "기술", "question": "질문"}]})
    monkeypatch.setattr(interview, "generate_structured", generate)
    client.post("/api/saved/a/interview", json={"action": "start"}, headers=A)
    assert "인덱스란?" in prompts[0]


def test_empty_and_missing(client, store):
    assert record(client, "없음", result="passed").status_code == 404
    other = {"X-User-Id": "00000000-0000-4000-8000-00000000000b"}
    assert client.get("/api/insights", headers=other).json() == {"levers": [], "experiences": [], "failures": [], "patterns": []}


def test_record_and_stages_stay_in_step(client):
    """지원 기록과 1차, 2차 단계는 어느 쪽에서 바꿔도 같은 결과를 보여 준다."""
    s = record(client, "b", result="failed", stage="interview").json()
    assert [x["result"] for x in s["stages"]] == ["passed", "rejected"]
    stages = [{"name": "서류", "result": "passed"}, {"name": "코딩테스트", "result": "rejected"}, {"name": "면접"}]
    s = client.patch("/api/saved/x", json={"stages": stages}, headers=A).json()
    assert s["rejected"] and (s["record"]["result"], s["record"]["stage"]) == ("failed", "test")
    s = record(client, "x", result="passed", stage="test").json()
    assert not s["rejected"] and [x["result"] for x in s["stages"]] == ["passed", "passed", None]
