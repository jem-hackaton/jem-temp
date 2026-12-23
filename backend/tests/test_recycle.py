"""불합격한 준비 되살리기: 남은 시간, 일정에서 빠지기, 다음 공고의 추가 시간."""

import pytest

import app.jobs.plan as plan
import app.jobs.recycle as recycle
import app.jobs.routes as routes
from app.jobs.recycle import DraftNexts
from app.jobs.store import get_store
from app.schemas import (Analysis, Card, CardSource, Plan, Posting, PostingList, Requirement, SavedPosting)

A = {"X-User-Id": "00000000-0000-4000-8000-00000000000a"}
USER = A["X-User-Id"]


def posting(id, type="job", deadline="2027-01-20", tags=()) -> Posting:
    return Posting(id=id, type=type, org=None, title=f"공고 {id}", deadline=deadline, tags=list(tags), url=None,
                   apply_url=None, source="테스트", details={})


def saved(id, gaps=(), **kw) -> SavedPosting:
    return SavedPosting(posting=posting(id, **kw), saved_at="2027-01-01", analysis=Analysis(
        summary="", basis="original", score=None, essay_questions=[], schedule=[],
        requirements=[Requirement(text=g, kind="required", status="gap", evidence=[]) for g in gaps]))


def card(id, ids, text, status="done", hours=8, kind="study") -> Card:
    return Card(id=id, kind=kind, title=id, hours=hours, steps=[], status=status,
                sources=[CardSource(posting_id=i, text=text) for i in ids])


@pytest.fixture(autouse=True)
def isolated(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "")
    for module in (plan, recycle):
        monkeypatch.setattr(module, "today", lambda: "2027-01-01")
    get_store.cache_clear()
    store = get_store()
    store.put_saved(USER, saved("a", ["Docker", "AWS"]))
    store.put_saved(USER, saved("b", ["Docker"]))
    store.put_plan(USER, Plan(cards=[
        card("docker", ["a", "b"], "Docker"), card("aws", ["a"], "AWS", status="todo"),
        Card(id="resume:a", kind="resume", title="이력서", hours=3, steps=[], status="done"),
        Card(id="submit:a", kind="submit", title="제출", hours=1, steps=[], status="done")]))
    yield
    get_store.cache_clear()


def reject(client, value=True):
    return client.patch("/api/saved/a", json={"rejected": value}, headers=A).json()


def test_only_finished_reusable_work_is_kept(client):
    r = client.get("/api/saved/a/recycle", headers=A).json()
    assert (r["spent_hours"], r["kept_hours"]) == (10, 8)  # 도커 8. 회사에 맞춘 이력서 1시간의 절반은 버리고, 제출은 0
    assert r["works"][0] == {"title": "docker", "hours": 8, "kept": 8}


def test_rejected_posting_leaves_the_schedule_but_finished_work_stays(client):
    assert reject(client)["rejected"]
    v = client.get("/api/plan", headers=A).json()
    ids = {c["id"] for c in v["cards"]}
    assert "aws" not in ids and "interview:a" not in ids
    assert {"docker", "resume:a", "submit:a", "submit:b"} <= ids
    assert v["warnings"] == [] and not v["needs_sync"]
    reject(client, False)  # 잘못 눌렀으면 되돌린다
    assert "aws" in {c["id"] for c in client.get("/api/plan", headers=A).json()["cards"]}


def test_next_postings_count_only_extra_hours(client, monkeypatch):
    board = [posting("n1", tags=["docker"]), posting("n2", tags=["docker"]), posting("n3", type="contest", tags=["docker"]),
             posting("n4", tags=["회계"]), posting("n5", deadline="2027-01-02", tags=["docker"]),
             posting("n6", deadline="2027-01-03", tags=["docker"])]

    async def load():
        return PostingList(postings=board, sources=[])

    async def generate(prompt, schema, system=None):
        # 유형이 다르거나, 겹치는 말이 없거나, 마감이 너무 가까운 공고는 보내지 않는다
        assert not any(f"공고 {n}" in prompt for n in ("n3", "n4", "n5"))
        need = {"title": "k8s 익히기", "hours": 6}
        both = [{"title": "도커", "hours": 8, "done_id": "D0"}, {**need, "done_id": "D9"}]
        return DraftNexts.model_validate({"postings": [
            {"posting_id": "P0", "needs": both},  # n6: 마감까지 12시간뿐이라 20시간을 못 채운다
            {"posting_id": "P1", "needs": [{**need, "done_id": None}]},  # n1: 다시 쓰는 준비가 없다
            {"posting_id": "P2", "needs": both}]})
    monkeypatch.setattr(routes, "load_postings", load)
    monkeypatch.setattr(recycle, "generate_structured", generate)
    reject(client)
    got = client.post("/api/saved/a/recycle", headers=A).json()
    assert [(n["posting"]["id"], n["saved"], n["reused"]) for n in got] == [("b", True, ["docker"]), ("n2", False, ["docker"])]
    common, company = 4 + 6 + 4, 1 + 2 + 2 + 1  # 공통 준비를 아직 안 했으면 함께 센다
    assert got[1]["extra_hours"] == 6 + common + company
    assert got[0]["extra_hours"] == common + company


def test_nothing_finished_means_nothing_to_reuse(client):
    get_store().put_plan(USER, Plan())
    assert client.get("/api/saved/a/recycle", headers=A).json()["spent_hours"] == 0
    assert client.post("/api/saved/a/recycle", headers=A).json() == []


def test_finished_essay_reopens_when_new_question_joins():
    p = Plan(cards=[card("e", ["a"], "협업", kind="essay")])
    item = plan.Item(source=CardSource(posting_id="b", text="협업 사례"), is_question=True)
    draft = plan.DraftPlan.model_validate({"tasks": [{"existing_id": "C0", "title": "", "kind": "essay", "item_ids": ["I0"],
                                                      "hours": 4, "steps": [], "exam": None}]})
    plan.apply_tasks(p, [item], draft, p.model_copy(deep=True))
    assert p.cards[0].status == "doing"


def test_stages_decide_the_result_one_by_one(client):
    def results(**body):
        r = client.patch("/api/saved/a", json=body, headers=A).json()
        return [s["result"] for s in r["stages"]], r["passed"], r["rejected"]

    def stages(*rs):
        return [{"name": f"{n}단계", "result": r} for n, r in enumerate(rs)]

    before = client.get("/api/plan", headers=A).json()["cards"]
    assert results(stages=stages("passed", None, None)) == (["passed", None, None], False, False)
    assert client.get("/api/plan", headers=A).json()["cards"] == before  # 합격은 일정을 바꾸지 않는다
    assert results(rejected=True) == (["passed", "rejected", None], False, True)  # 지금 단계에서 떨어진다
    assert results(rejected=False) == (["passed", None, None], False, False)
    assert results(stages=stages("passed", "passed", "passed")) == (["passed"] * 3, True, False)
    # 앞 단계 결과가 없으면 뒤 단계 결과는 남지 않는다
    assert results(stages=stages(None, "passed", "rejected")) == ([None] * 3, False, False)
    assert client.patch("/api/saved/a", json={"stages": []}, headers=A).status_code == 422


def test_default_stages_and_results_saved_before_stages_existed():
    old = saved("x").model_dump()
    assert [s["name"] for s in old["stages"]] == ["서류", "면접"]
    assert [s.name for s in saved("y", type="contest").stages] == ["심사"]
    del old["stages"]
    r = SavedPosting.model_validate(old | {"rejected": True})
    assert r.rejected and [s.result for s in r.stages] == ["rejected", None]
