"""자격증 추천: 아는 시험만, 이미 딴 것은 빼고, 고른 것만 일정에 넣는다."""

import pytest

import app.jobs.certs as certs
import app.jobs.plan as plan
from app.jobs.store import get_store
from app.schemas import Card, CardSource, Plan, Spec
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
        return schema.model_validate({"certs": [{"exam_id": e, "posting_ids": p, "reason": "도움이 돼요."} for e, p in picks]})
    monkeypatch.setattr(certs, "generate_structured", generate)
    return prompts


def spec(**kw) -> Spec:
    base = dict(name=None, school=None, major=None, grade=None, gpa=None, desired_roles=[], skills=[], projects=[],
                experiences=[], certificates=[], awards=[], languages=[], links=[])
    return Spec(**base | kw)


def test_suggests_known_certs_with_schedule(client, monkeypatch):
    put(saved("a", deadline="2027-02-01"))
    fake_llm(monkeypatch, ("sqld", ["P0", "P9"]), ("sqld", ["P0"]), ("toeic", ["P9"]))
    [s] = client.post("/api/plan/certs", headers=A).json()
    assert (s["name"], s["posting_ids"], s["exam"]["in_time"]) == ("SQLD", ["a"], False)
    assert get_store().get_plan(USER).cards == []  # 추천만으로는 일정이 바뀌지 않는다


def test_skips_owned_and_planned_certs(client, monkeypatch):
    put(saved("a", gaps=["정보처리기사"]))
    get_store().put_spec(USER, spec(certificates=["SQLD"], languages=["TOEIC 850"]))
    get_store().put_plan(USER, Plan(cards=[Card(id="c", kind="cert", title="기사", hours=8, steps=[], exam_id="ntq-engineer",
                                                sources=[CardSource(posting_id="a", text="정보처리기사")])]))
    prompts = fake_llm(monkeypatch, ("sqld", ["P0"]), ("adsp", ["P0"]))
    assert [s["exam_id"] for s in client.post("/api/plan/certs", headers=A).json()] == ["adsp"]
    assert '"toeic"' not in prompts[0] and '"ntq-engineer"' not in prompts[0]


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
