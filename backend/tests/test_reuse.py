"""완료한 카드 재사용 제안: 같은 준비, 보완 필요, 회사 전용 준비."""

import pytest


import app.jobs.reuse as reuse
from app.jobs.store import get_store
from app.schemas import Card, CardSource, Plan
from test_plan import A, USER, card, fake_llm, isolated, put, saved  # noqa: F401  (isolated는 자동 적용)


def fake_match(monkeypatch, *matches):
    prompts = []

    async def generate(prompt, schema, system=None):
        prompts.append(prompt)
        return schema.model_validate({"matches": [
            {"new_id": "N0", "done_id": "D0", "match": "same", "reason": "이유", "missing_title": "", "missing_hours": 0,
             "missing_steps": [], **m} for m in matches]})
    monkeypatch.setattr(reuse, "generate_structured", generate)
    return prompts


def register_b(client, monkeypatch, match, *, text="컨테이너", kind="study", done_text="Docker"):
    """A의 카드 하나를 끝낸 뒤 B를 등록한다."""
    question = kind == "essay"
    items = {"questions": [done_text]} if question else {"gaps": [done_text]}
    new = {"questions": [text]} if question else {"gaps": [text]}
    put(saved("a", **items), saved("b", **new))
    get_store().put_plan(USER, Plan(cards=[card("base", text=done_text, kind=kind, status="done")]))
    fake_llm(monkeypatch, {"item_ids": ["I0"], "title": "새 준비", "kind": kind, "hours": 8})
    prompts = fake_match(monkeypatch, match)
    v = client.post("/api/plan/sync", headers=A).json()
    return v, next(c for c in v["cards"] if c["title"] == "새 준비"), prompts


def decide(client, card_id, apply=True):
    return client.post(f"/api/plan/cards/{card_id}/reuse", json={"apply": apply}, headers=A)


def line(v, id):
    return next(x for x in v["lines"] if x["posting_id"] == id)


def test_same_work_changes_schedule_only_after_apply(client, monkeypatch):
    v, new, prompts = register_b(client, monkeypatch, {})
    assert "Docker" in prompts[0]
    assert (new["status"], new["hours"], new["reuse"]["match"], new["reuse"]["card_id"]) == ("todo", 8, "same", "base")
    before = line(v, "b")["remaining"]

    v = decide(client, new["id"]).json()
    base = next(c for c in v["cards"] if c["id"] == "base")
    assert (base["status"], sorted(base["posting_ids"])) == ("done", ["a", "b"])
    assert new["id"] not in {c["id"] for c in v["cards"]}
    assert (line(v, "b")["remaining"], v["needs_sync"]) == (before - 1, False)
    assert decide(client, new["id"]).status_code == 409


def test_partial_overlap_leaves_only_the_missing_part(client, monkeypatch):
    v, new, _ = register_b(client, monkeypatch, {"match": "partial", "missing_title": "Compose 익히기", "missing_hours": 3})
    before = line(v, "b")["remaining"]
    v = decide(client, new["id"]).json()
    got = next(c for c in v["cards"] if c["id"] == new["id"])
    assert (got["title"], got["hours"], got["status"], got["reuse"]["applied"]) == ("Compose 익히기", 3, "todo", True)
    assert line(v, "b")["remaining"] == before
    assert "base" in {s["card_id"] for s in line(v, "b")["stations"]}  # 완료한 역을 함께 지나간다


def test_declined_offer_keeps_the_new_card(client, monkeypatch):
    _, new, _ = register_b(client, monkeypatch, {})
    got = next(c for c in decide(client, new["id"], False).json()["cards"] if c["id"] == new["id"])
    assert (got["reuse"], got["hours"], got["posting_ids"]) == (None, 8, ["b"])


def test_reopened_base_withdraws_the_offer(client, monkeypatch):
    _, new, _ = register_b(client, monkeypatch, {})
    v = client.patch("/api/plan/cards/base", json={"status": "doing"}, headers=A).json()
    assert all(c["reuse"] is None for c in v["cards"])
    assert decide(client, new["id"]).status_code == 409


@pytest.mark.parametrize("text", ["지원 동기를 쓰세요", "지원하게 된 이유", "입사 후 포부", "당사 서비스의 개선점"])
def test_company_only_work_is_never_compared(client, monkeypatch, text):
    _, new, prompts = register_b(client, monkeypatch, {}, text=text, kind="essay", done_text="협업 경험")
    assert new["reuse"] is None and prompts == []


def test_essay_is_never_finished_by_reuse_and_kinds_do_not_mix(client, monkeypatch):
    _, new, _ = register_b(client, monkeypatch, {}, text="협업 사례", kind="essay", done_text="협업 경험")
    assert (new["reuse"]["match"], new["reuse"]["title"]) == ("partial", "새 준비")


def test_company_name_blocks_reuse():
    s = saved("b")
    s.posting.org = "한빛소프트"
    c = Card(id="x", kind="study", title="조사하기", hours=2, steps=[], sources=[CardSource(posting_id="b", text="한빛소프트 제품 이해")])
    assert reuse.comparable([c], [s]) == []
