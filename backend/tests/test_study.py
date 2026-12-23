"""공부 루틴: 날짜 나누기, 학습지, 퀴즈 채점과 카드 완료."""

import pytest

import app.jobs.plan as plan
import app.jobs.study as study
from app.jobs.store import get_store
from app.jobs.study import DraftLesson, DraftStudy
from app.schemas import Analysis, Card, CardSource, Plan, Posting, Requirement, SavedPosting

A = {"X-User-Id": "00000000-0000-4000-8000-00000000000a"}
USER = A["X-User-Id"]
URL = "/api/plan/cards/docker/study"


@pytest.fixture(autouse=True)
def isolated(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "")
    get_store.cache_clear()
    get_store().put_saved(USER, SavedPosting(
        posting=Posting(id="a", type="job", org=None, title="공고", deadline=None, tags=[], url=None, apply_url=None, source="", details={}),
        saved_at="", analysis=Analysis(summary="", basis="original", score=None, essay_questions=[], schedule=["코딩테스트: 2099-01-01"],
                                       requirements=[Requirement(text="Docker", kind="required", status="gap", evidence=[])])))
    get_store().put_plan(USER, Plan(cards=[Card(id="docker", kind="study", title="Docker 익히기", hours=8, steps=[],
                                               sources=[CardSource(posting_id="a", text="Docker")])]))
    yield
    get_store.cache_clear()


@pytest.fixture
def llm(monkeypatch):
    calls = []

    async def generate(prompt, schema, system=None):
        calls.append(schema)
        if schema is DraftStudy:
            return DraftStudy.model_validate({"days": [{"title": f"{n}일", "tasks": [{"text": "하기", "kind": "읽기", "method": ["가", "나"], "minutes": 200, "done_when": "설명할 수 있다"}] * 6, "site_ids": ["dockerfile", "지어낸-사이트"]} for n in range(12)]})
        q = {"question": "?", "choices": ["가", "나", "다", "라"], "answer": 1, "explanation": "이유"}
        return DraftLesson.model_validate({"summary": ["핵심"], "problems": [], "site_ids": ["docker", "지어낸-사이트"],
                                           "quiz": [{**q, "answer": 9}, q, q, q]})
    monkeypatch.setattr(study, "generate_structured", generate)
    return calls


def test_days_follow_card_hours_and_start_the_card(client, llm):
    assert client.get(URL, headers=A).json()["study"] is None
    v = client.post(URL, headers=A).json()
    assert len(v["study"]["days"]) == 2 and v["card"]["status"] == "doing"  # 8시간 = 하루 4시간씩 이틀
    assert [s["url"] for s in v["study"]["days"][0]["sites"]] == ["https://docs.docker.com/learn/content/write-your-first-dockerfile/"]
    client.post(URL, headers=A)
    assert llm == [DraftStudy]  # 다시 열어도 새로 만들지 않는다


def test_lesson_uses_only_known_sites_and_valid_quiz(client, llm):
    client.post(URL, headers=A)
    lesson = client.post(f"{URL}/0", headers=A).json()["study"]["days"][0]["lesson"]
    assert [s["url"] for s in lesson["sites"]] == ["https://docs.docker.com/get-started/"]
    assert [q["answer"] for q in lesson["quiz"]] == [1, 1, 1]
    client.post(f"{URL}/0", headers=A)
    assert llm.count(DraftLesson) == 1


def test_quiz_completes_day_then_card(client, llm):
    client.post(URL, headers=A)
    for n in (0, 1):
        client.post(f"{URL}/{n}", headers=A)
    quiz = lambda n, a: client.post(f"{URL}/{n}/quiz", json={"answers": a}, headers=A)  # noqa: E731
    assert not quiz(0, [1, 0, 0]).json()["study"]["days"][0]["done"]
    v = quiz(0, [1, 1, 0]).json()
    assert v["study"]["days"][0]["done"] and v["card"]["status"] == "doing"
    assert quiz(1, [1, 1, 1]).json()["card"]["status"] == "done"
    assert quiz(1, [1]).status_code == 422


def test_study_survives_sync_and_dies_with_card(client, llm):
    client.post(URL, headers=A)
    client.post("/api/plan/sync", headers=A)
    assert client.get(URL, headers=A).json()["study"]
    client.delete("/api/saved/a", headers=A)
    assert client.get(URL, headers=A).status_code == 404
    client.post("/api/plan/sync", headers=A)
    assert get_store().get_plan(USER).studies == {}


def test_only_study_cards(client, llm):
    assert client.post("/api/plan/cards/submit:a/study", headers=A).status_code == 404
    assert client.post("/api/plan/cards/test:a/study", headers=A).status_code == 200  # 저장 전인 코딩테스트 카드도 된다
    assert client.post(f"{URL}/0", headers=A).status_code == 404  # 루틴을 먼저 만들어야 한다


def test_plan_shows_todays_part_and_hides_it_when_done(client, llm, monkeypatch):
    today = lambda: client.get("/api/plan", headers=A).json()["today"]  # noqa: E731
    assert today() == []  # 시작하지 않은 공부는 나오지 않는다
    monkeypatch.setattr(study, "today", lambda: "2027-01-01")
    monkeypatch.setattr(plan, "today", lambda: "2027-01-01")
    client.post(URL, headers=A)
    assert [(t["card_id"], t["number"], t["total"], t["late"]) for t in today()] == [("docker", 1, 2, 0)]
    client.post(f"{URL}/0", headers=A)
    client.post(f"{URL}/0/quiz", json={"answers": [1, 1, 1]}, headers=A)
    assert today() == []  # 2일차는 내일 분량이다
    monkeypatch.setattr(plan, "today", lambda: "2027-01-04")
    assert [(t["number"], t["late"]) for t in today()] == [(2, 2)]
    client.patch("/api/plan/cards/docker", json={"status": "done"}, headers=A)
    assert today() == []


@pytest.mark.parametrize("hours,daily,expected", [(8, 4, (2, 240)), (8, 2, (4, 120)), (3, 4, (1, 180)), (100, 2, (8, 120)), (1, 8, (1, 60))])
def test_split_follows_daily_hours(hours, daily, expected):
    assert study.split(hours, daily) == expected


def test_task_minutes_never_exceed_the_day(client, llm):
    get_store().put_plan(USER, get_store().get_plan(USER).model_copy(update={"daily_hours": 2}))
    days = client.post(URL, headers=A).json()["study"]["days"]
    assert len(days) == 4 and all(sum(t["minutes"] for t in d["plan"]) <= 120 for d in days)
    assert days[0]["tasks"] == [t["text"] for t in days[0]["plan"]] and days[0]["plan"][0]["done_when"]


def test_edited_card_hours_are_split(client, llm):
    client.patch("/api/plan/cards/docker", json={"hours": 12}, headers=A)
    assert len(client.post(URL, headers=A).json()["study"]["days"]) == 3


def test_old_study_without_task_plan_still_opens(client, llm):
    old = get_store().get_plan(USER).model_dump()
    old["studies"] = {"docker": {"started_on": "2027-01-01", "days": [{"title": "옛날", "tasks": ["하기"]}]}}
    get_store().put_plan(USER, Plan.model_validate(old))
    assert client.get(URL, headers=A).json()["study"]["days"][0]["plan"] == []


def test_checking_tasks_updates_today_and_finishes_the_day(client, llm, monkeypatch):
    monkeypatch.setattr(study, "today", lambda: "2027-01-01")
    monkeypatch.setattr(plan, "today", lambda: "2027-01-01")
    days = client.post(URL, headers=A).json()["study"]["days"]
    today = lambda: client.get("/api/plan", headers=A).json()["today"]  # noqa: E731
    total = sum(t["minutes"] for t in days[0]["plan"])
    assert (today()[0]["left"], today()[0]["minutes"]) == (total, days[0]["plan"][0]["minutes"])
    check = lambda d, i, done=True: client.patch(f"{URL}/{d}/tasks/{i}", json={"done": done}, headers=A)  # noqa: E731
    check(0, 0)
    assert today()[0]["left"] == total - days[0]["plan"][0]["minutes"]
    for i in range(1, len(days[0]["plan"])):
        v = check(0, i).json()
    assert v["study"]["days"][0]["done"] and today() == []
    for i in range(len(days[1]["plan"])):
        v = check(1, i).json()
    assert v["card"]["status"] == "done"
    v = check(1, 0, False).json()
    assert v["card"]["status"] == "doing" and not v["study"]["days"][1]["done"]
    assert check(0, 99).status_code == 404 and check(9, 0).status_code == 404


def test_unchecking_keeps_a_day_passed_by_quiz(client, llm):
    client.post(URL, headers=A)
    client.post(f"{URL}/0", headers=A)
    client.post(f"{URL}/0/quiz", json={"answers": [1, 1, 1]}, headers=A)
    client.patch(f"{URL}/0/tasks/0", json={"done": True}, headers=A)
    v = client.patch(f"{URL}/0/tasks/0", json={"done": False}, headers=A).json()
    assert v["study"]["days"][0]["done"]
