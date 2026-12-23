"""공부 루틴: 날짜 나누기, 공부법, 할 일 체크와 카드 완료."""

from types import SimpleNamespace

import pytest

import app.jobs.plan as plan
import app.jobs.study as study
import app.llm.client as client_module
from app.jobs.store import get_store
from app.jobs.study import DraftStudy
from app.schemas import Analysis, Card, CardSource, Plan, Posting, Requirement, SavedPosting, Portfolio, Spec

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


def draft(site_id="dockerfile"):
    task = {"text": "하기 https://made.up/x", "kind": "읽기", "method": ["가", "나 (https://made.up)"], "minutes": 200,
            "amount": "3문제", "done_when": "설명할 수 있다", "site_id": site_id}
    day = {"title": "하루", "tasks": [task, {**task, "site_id": "지어낸-사이트"}]}
    return {"steps": [{"title": "기초", "goal": "설명한다"}], "approach": "따라 하기", "reason": "손에 익어요",
            "mistakes": ["읽기만 하기"], "stuck": "20분 뒤에 풀이를 봐요", "days": [day] * 12}


@pytest.fixture
def llm(monkeypatch):
    calls = []

    async def generate(prompt, schema, system=None):
        calls.append(system)
        return DraftStudy.model_validate(draft())
    monkeypatch.setattr(study, "generate_structured", generate)
    return calls


def check(client, day, index, done=True, url=URL):
    return client.patch(f"{url}/{day}/tasks/{index}", json={"done": done}, headers=A)


def test_days_follow_card_hours_and_start_the_card(client, llm):
    assert client.get(URL, headers=A).json()["study"] is None
    v = client.post(URL, headers=A).json()
    assert len(v["study"]["days"]) == 2 and v["card"]["status"] == "doing"  # 8시간 = 하루 4시간씩 이틀
    assert v["study"]["guide"]["steps"][0]["title"] == "기초"
    client.post(URL, headers=A)
    assert len(llm) == 1  # 다시 열어도 새로 만들지 않는다


def test_links_come_only_from_the_list(client, llm):
    day = client.post(URL, headers=A).json()["study"]["days"][0]
    url = "https://docs.docker.com/learn/content/write-your-first-dockerfile/"
    assert [t["site"] and t["site"]["url"] for t in day["plan"]] == [url, None]
    assert [s["url"] for s in day["sites"]] == [url]
    assert "made.up" not in str(day)


def test_method_differs_by_kind(client, llm):
    client.post(URL, headers=A)
    client.post("/api/plan/cards/test:a/study", headers=A)
    assert "기술 스택" in llm[0] and "코딩테스트" in llm[1]


def test_checking_every_task_completes_days_then_card(client, llm):
    days = client.post(URL, headers=A).json()["study"]["days"]
    for n, d in enumerate(days):
        for i in range(len(d["plan"])):
            v = check(client, n, i).json()
    assert all(d["done"] for d in v["study"]["days"]) and v["card"]["status"] == "done"
    assert client.patch(f"{URL}/0", json={"done": False}, headers=A).status_code == 409


def test_old_routine_keeps_quiz_record_and_finishes_by_day(client, llm):
    old = get_store().get_plan(USER).model_dump()
    old["studies"] = {"docker": {"started_on": "2027-01-01", "days": [
        {"title": "옛날", "tasks": ["하기"], "lesson": {"quiz": []}, "answers": [1], "done": True},
        {"title": "둘째", "tasks": ["하기"]}]}}
    get_store().put_plan(USER, Plan.model_validate(old))
    v = client.get(URL, headers=A).json()
    assert v["study"]["guide"] is None and v["study"]["days"][0]["done"]
    v = client.patch(f"{URL}/1", json={"done": True}, headers=A).json()
    assert v["card"]["status"] == "done"
    assert get_store().get_plan(USER).studies["docker"].days[0].answers == [1]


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
    assert check(client, 0, 0).status_code == 404  # 루틴을 먼저 만들어야 한다


def test_plan_shows_todays_part_and_hides_it_when_done(client, llm, monkeypatch):
    today = lambda: client.get("/api/plan", headers=A).json()["today"]  # noqa: E731
    assert today() == []  # 시작하지 않은 공부는 나오지 않는다
    monkeypatch.setattr(study, "today", lambda: "2027-01-01")
    monkeypatch.setattr(plan, "today", lambda: "2027-01-01")
    days = client.post(URL, headers=A).json()["study"]["days"]
    assert [(t["card_id"], t["number"], t["total"], t["late"]) for t in today()] == [("docker", 1, 2, 0)]
    for i in range(len(days[0]["plan"])):
        check(client, 0, i)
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
    assert days[0]["plan"][0]["amount"] == "3문제"


def test_edited_card_hours_are_split(client, llm):
    client.patch("/api/plan/cards/docker", json={"hours": 12}, headers=A)
    assert len(client.post(URL, headers=A).json()["study"]["days"]) == 3


def test_old_study_without_task_plan_still_opens(client, llm):
    old = get_store().get_plan(USER).model_dump()
    old["studies"] = {"docker": {"started_on": "2027-01-01", "days": [{"title": "옛날", "tasks": ["하기"]}]}}
    get_store().put_plan(USER, Plan.model_validate(old))
    assert client.get(URL, headers=A).json()["study"]["days"][0]["plan"] == []


def test_checking_a_task_updates_remaining_time(client, llm, monkeypatch):
    monkeypatch.setattr(study, "today", lambda: "2027-01-01")
    monkeypatch.setattr(plan, "today", lambda: "2027-01-01")
    tasks = client.post(URL, headers=A).json()["study"]["days"][0]["plan"]
    today = lambda: client.get("/api/plan", headers=A).json()["today"][0]  # noqa: E731
    total = sum(t["minutes"] for t in tasks)
    assert (today()["left"], today()["minutes"]) == (total, tasks[0]["minutes"])
    check(client, 0, 0)
    assert today()["left"] == total - tasks[0]["minutes"]
    assert check(client, 0, 99).status_code == 404 and check(client, 9, 0).status_code == 404


def test_only_short_spec_lines_are_sent(client, llm, monkeypatch):
    prompts = []

    async def generate(prompt, schema, system=None):
        prompts.append(prompt)
        return DraftStudy.model_validate(draft())
    monkeypatch.setattr(study, "generate_structured", generate)
    get_store().put_spec(USER, Spec(skills=["Java"], links=["https://github.com/x"],
                                    portfolio=Portfolio(filename="p.pdf", size=1, uploaded_at="", text="긴 포트폴리오 글")))
    client.post(URL, headers=A)
    assert "Java" in prompts[0] and "긴 포트폴리오 글" not in prompts[0] and "github.com/x" not in prompts[0]


def test_usage_is_logged_without_content(caplog):
    usage = SimpleNamespace(input_tokens=100, output_tokens=50, input_tokens_details=SimpleNamespace(cached_tokens=10),
                            output_tokens_details=SimpleNamespace(reasoning_tokens=30))
    with caplog.at_level("INFO", logger="uvicorn.error"):
        client_module._log_usage("DraftStudy", SimpleNamespace(usage=usage))
        client_module._log_usage("DraftStudy", SimpleNamespace())
    assert [r.getMessage() for r in caplog.records] == ["LLM DraftStudy 입력=100 캐시=10 출력=50 추론=30"]
