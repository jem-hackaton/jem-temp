"""자격증 추천: 아는 시험만, 이미 딴 것은 빼고, 고른 것만 일정에 넣는다."""

from typing import get_args

import pytest

import app.jobs.certs as certs
import app.jobs.plan as plan
from app.jobs.store import get_store
from app.schemas import Card, CardSource, ExamId, Plan, Spec
from tests.test_plan import A, USER, put, saved


@pytest.fixture(autouse=True)
def isolated(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "")
    for module in (plan, certs):
        monkeypatch.setattr(module, "today", lambda: "2027-01-01")
    get_store.cache_clear()
    yield
    get_store.cache_clear()


def fake_llm(monkeypatch, *picks):
    prompts = []

    async def generate(prompt, schema, system=None):
        prompts.append(prompt)
        return schema.model_validate({"certs": [{"exam_id": e, "posting_ids": p, "fit": fit[0] if fit else "some",
                                                 "reason": "도움이 돼요."} for e, p, *fit in picks]})
    monkeypatch.setattr(certs, "generate_structured", generate)
    return prompts


def test_suggests_known_certs_with_schedule(client, monkeypatch):
    put(saved("a", deadline="2027-02-01"))
    fake_llm(monkeypatch, ("sqld", ["P0", "P9"]), ("sqld", ["P0"]), ("toeic", ["P9"]))
    [s] = client.post("/api/plan/certs", headers=A).json()
    assert (s["name"], s["posting_ids"], s["exam"]["in_time"]) == ("SQLD", ["a"], False)
    assert get_store().get_plan(USER).cards == []  # 추천만으로는 일정이 바뀌지 않는다


def test_skips_owned_and_planned_certs(client, monkeypatch):
    put(saved("a", gaps=["정보처리기사"]))
    get_store().put_spec(USER, Spec.model_validate(
        {"certificates": [{"name": "SQLD", "issuer": None, "acquired": None}], "languages": [{"test": "TOEIC", "score": "850", "acquired": None}]}))
    get_store().put_plan(USER, Plan(cards=[Card(id="c", kind="cert", title="기사", hours=8, steps=[], exam_id="ntq-engineer",
                                                sources=[CardSource(posting_id="a", text="정보처리기사")])]))
    prompts = fake_llm(monkeypatch, ("sqld", ["P0"]), ("adsp", ["P0"]))
    assert [s["exam_id"] for s in client.post("/api/plan/certs", headers=A).json()] == ["adsp"]
    assert '"toeic"' not in prompts[0] and '"ntq-engineer"' not in prompts[0]


def test_orders_by_fit_to_postings(client, monkeypatch):
    """공고에 적힌 것, 핵심 업무와 맞는 것, 일부 도움이 되는 것 순. 같으면 맞는 공고가 많은 순."""
    put(saved("a"), saved("b", gaps=["리눅스 마스터 2급 우대"]))
    fake_llm(monkeypatch, ("aws-ccp", ["P0", "P1"]), ("cka", ["P0"], "high"), ("linux-master-2", ["P0"]), ("aws-saa", ["P0", "P1"], "high"))
    out = client.post("/api/plan/certs", headers=A).json()
    assert [(s["exam_id"], s["fit"]) for s in out] == [
        ("linux-master-2", "named"), ("aws-saa", "high"), ("cka", "high"), ("aws-ccp", "some")]
    assert out[0]["posting_ids"] == ["a", "b"]  # AI가 빠뜨려도 이름이 적힌 공고는 넣는다
    assert out[1]["exam"] is None and "원하는 날" in out[1]["note"]  # 정기 회차가 없는 시험


def test_every_cert_has_schedule_and_words():
    assert set(certs.CERTS) == set(plan.EXAM_WORDS) == set(plan._exams()) == set(get_args(ExamId))


@pytest.mark.parametrize("text, found", [
    ("CKAD 보유자", ["ckad"]), ("AWS Certified Solutions Architect - Associate", ["aws-saa"]), ("빅데이터 분석기사", ["bigdata-engineer"]),
    ("SQL 개발자 자격", ["sqld"]), ("Kubernetes 운영 경험", []), ("Terraform 경험", [])])
def test_finds_exam_names(text, found):
    assert plan.exams_in(text) == found


def test_required_cert_gets_its_own_schedule():
    """AI가 큐넷 기사로 묶어도 시행 기관이 다른 기사는 제 일정을 쓴다."""
    items = [plan.Item(source=CardSource(posting_id="a", text="정보보안기사 보유자"), is_question=False)]
    draft = plan.DraftPlan.model_validate({"tasks": [{"existing_id": None, "title": "정보보안기사 준비하기", "kind": "cert", "item_ids": ["I0"],
                                                       "hours": 20, "steps": [], "exam": "ntq-engineer"}]})
    p = Plan()
    plan.apply_tasks(p, items, draft, Plan())
    assert p.cards[0].exam_id == "security-engineer"


def test_no_active_posting_does_not_call_llm(client, monkeypatch):
    put(saved("a", deadline="2026-12-01"))
    prompts = fake_llm(monkeypatch)
    assert client.post("/api/plan/certs", headers=A).json() == [] and prompts == []


def test_added_cert_stays_until_its_posting_is_removed(client):
    put(saved("a"))
    add = lambda ids: client.post("/api/plan/certs/sqld", json={"posting_ids": ids}, headers=A)  # noqa: E731
    assert add(["없는 공고"]).status_code == 404
    add(["a"])
    add(["a"])  # 두 번 눌러도 하나
    client.post("/api/plan/sync", headers=A)
    [card] = [c for c in client.get("/api/plan", headers=A).json()["cards"] if c["kind"] == "cert"]
    assert (card["recommended"], card["title"], card["due"]) == (True, "SQLD 준비하기", "2027-03-12")  # 시험 전날
    assert client.get(f"/api/plan/cards/{card['id']}/study", headers=A).status_code == 200  # 공부 루틴으로 이어진다
    client.delete("/api/saved/a", headers=A)
    assert client.get("/api/plan", headers=A).json()["cards"] == []


def test_unknown_exam_is_rejected(client):
    assert client.post("/api/plan/certs/nope", json={"posting_ids": ["a"]}, headers=A).status_code == 422
