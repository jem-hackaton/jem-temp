"""키워드 추천: 공고 전체를 보고 고르고, 설명은 처음 열 때만 만들고, 링크는 확인한 목록에서만 쓴다."""

import pytest

import app.jobs.certs as certs
import app.jobs.keywords as keywords
import app.jobs.plan as plan
from app.jobs.store import get_store
from app.schemas import AnswerFeedback, ApplyRecord, Documents, Interview, InterviewTurn, Spec
from tests.test_plan import A, USER, put, saved

URL = "/api/plan/keywords"


@pytest.fixture(autouse=True)
def isolated(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "")
    for module in (plan, certs):
        monkeypatch.setattr(module, "today", lambda: "2027-01-01")
    get_store.cache_clear()
    yield
    get_store.cache_clear()


def word(title="트랜잭션 격리 수준", ids=("P0",)):
    return {"title": title, "reason": "주문 처리에 필요해요.", "posting_ids": list(ids)}


def topic(id):
    return {"topic_id": id, "reason": "기초예요."}


def fake_llm(monkeypatch, interview=(), coding=(), developer=True, **detail):
    prompts = []
    answers = {
        "DraftAdvice": {"developer": developer, "interview": list(interview), "coding": list(coding)},
        "DraftDetail": {"summary": "동시에 실행될 때의 약속이에요. https://fake.example", "mine": "주문 경험을 말해요.", "evidence_ids": ["S1"],
                        "questions": [{"question": "왜 필요한가요?", "answer": "정합성을 지켜요."}], "site_id": "postgres-tx", **detail},
    }

    async def generate(prompt, schema, system=None):
        prompts.append(prompt)
        return schema.model_validate(answers[schema.__name__])
    monkeypatch.setattr(keywords, "generate_structured", generate)
    return prompts


def suggest(client):
    return client.post(URL, headers=A).json()


def test_suggests_and_keeps_last_advice(client, monkeypatch):
    put(saved("a"), saved("b"))
    fake_llm(monkeypatch, [word(ids=["P0", "P1", "P9"]), word(), word("인덱스", ["P9"])],
             [topic("hash"), topic("hash"), topic("없는 유형"), topic("dp")])
    assert client.get(URL, headers=A).json() is None
    advice = suggest(client)
    [k] = advice["interview"]
    assert (k["title"], k["posting_ids"], k["detail"]) == ("트랜잭션 격리 수준", ["a", "b"], None)
    assert [t["title"] for t in advice["coding"]] == ["해시", "동적 계획법(DP)"]
    assert client.get(URL, headers=A).json() == advice


def test_limits_counts(client, monkeypatch):
    put(saved("a"))
    fake_llm(monkeypatch, [word(str(n)) for n in range(8)], [topic(i) for i in keywords.topics()])
    advice = suggest(client)
    assert (len(advice["interview"]), len(advice["coding"])) == (5, 3)


def test_other_jobs_get_no_coding_test(client, monkeypatch):
    put(saved("a"))
    fake_llm(monkeypatch, [word("지표 설계")], [topic("hash")], developer=False)
    advice = suggest(client)
    assert (advice["developer"], advice["coding"]) == (False, [])


def test_uses_weak_answers_and_real_questions(client, monkeypatch):
    def turn(question, score, kind="기술"):
        return InterviewTurn(kind=kind, question=question, answer="답",
                             feedback=AnswerFeedback(score=score, good="", improve="원리 설명", example=""))
    old = saved("old", deadline="2026-12-01")
    old.record = ApplyRecord(interview_questions=["GC를 설명해 주세요"])
    put(saved("a"), old)
    get_store().put_documents(USER, "a", Documents(interview=Interview(
        turns=[turn("약한 질문", 40), turn("잘한 질문", 90), turn("인성 질문", 10, "인성")])))
    prompts = fake_llm(monkeypatch, [word()])
    suggest(client)
    assert "약한 질문" in prompts[0] and "GC를 설명해 주세요" in prompts[0]
    assert "잘한 질문" not in prompts[0] and "인성 질문" not in prompts[0]
    assert "공고 old" not in prompts[0]


def test_needs_open_posting(client, monkeypatch):
    put(saved("a", deadline="2026-12-01"))
    prompts = fake_llm(monkeypatch, [word()])
    assert client.post(URL, headers=A).status_code == 409
    assert prompts == []


def test_empty_advice_keeps_the_last_one(client, monkeypatch):
    put(saved("a"))
    fake_llm(monkeypatch, [word()])
    advice = suggest(client)
    fake_llm(monkeypatch, [word(ids=["P9"])])
    assert client.post(URL, headers=A).status_code == 502
    assert client.get(URL, headers=A).json() == advice


def test_detail_is_made_once_and_survives(client, monkeypatch):
    put(saved("a"))
    get_store().put_spec(USER, Spec(skills=["Java"]))
    prompts = fake_llm(monkeypatch, [word()])
    [k] = suggest(client)["interview"]
    opened = client.post(f"{URL}/{k['id']}", headers=A).json()["detail"]
    assert opened["summary"] == "동시에 실행될 때의 약속이에요."
    assert opened["mine"] == "주문 경험을 말해요."
    assert opened["site"]["url"].startswith("https://www.postgresql.org/")
    client.post("/api/plan/certs/sqld", json={"posting_ids": ["a"]}, headers=A)  # 일정을 고쳐도 남는다
    assert client.post(f"{URL}/{k['id']}", headers=A).json()["detail"] == opened
    assert len(prompts) == 2
    assert suggest(client)["interview"][0]["detail"] == opened  # 다시 추천받아도 같은 키워드의 설명은 남는다


def test_does_not_invent_my_experience_or_site(client, monkeypatch):
    put(saved("a"))
    fake_llm(monkeypatch, [word()], evidence_ids=["S9"], site_id="없는 곳")
    [k] = suggest(client)["interview"]
    detail = client.post(f"{URL}/{k['id']}", headers=A).json()["detail"]
    assert (detail["mine"], detail["site"]) == (None, None)


def test_unknown_keyword(client):
    assert client.post(f"{URL}/nope", headers=A).status_code == 404


def test_every_topic_has_an_easy_and_a_normal_problem():
    for id, t in keywords.topics().items():
        first = keywords.pick(id, set())
        assert len({p.url for p in first}) == 2
        assert first[0].level <= first[1].level <= 2
        for p in t["problems"]:
            assert p["url"].startswith("https://school.programmers.co.kr/learn/courses/30/lessons/")


def test_shows_other_problems_next_time():
    first = {p.url for p in keywords.pick("hash", set())}
    assert first.isdisjoint(p.url for p in keywords.pick("hash", first))
