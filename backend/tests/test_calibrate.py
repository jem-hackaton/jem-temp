"""예상 시간: 직접 고치기, 실제 기록, 종류별 보정, 범위 (ADR 0027)."""

import pytest

import app.jobs.plan as plan
from app.jobs import calibrate
from app.jobs.store import get_store
from app.schemas import Plan, TimeRecord
from tests.test_plan import card, saved

A = {"X-User-Id": "00000000-0000-4000-8000-00000000000a"}
USER = A["X-User-Id"]


@pytest.fixture(autouse=True)
def isolated(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "")
    monkeypatch.setattr(plan, "today", lambda: "2027-01-01")
    get_store.cache_clear()
    yield
    get_store.cache_clear()


def record(estimate, actual, kind="study"):
    return TimeRecord(kind=kind, estimate=estimate, actual=actual)


def view(cards, **kw):
    v = plan.build_view(Plan(cards=cards, **kw), [saved("a", gaps=["Docker", "SQL", "JPA", "SQLD"])])
    return v, {c.id: c for c in v.cards}


def test_factor_shrinks_toward_one_when_records_are_few():
    found = calibrate.calibrations(Plan(records={"x": record(10, 20), "y": record(10, 20)}))["study"]
    assert (found.count, found.ratio, found.factor) == (2, 2.0, 1.4)  # (2 + 2 + 3) / (2 + 3)
    one = calibrate.calibrations(Plan(records={"x": record(1, 100)}))["study"]
    assert one.factor == 1.75  # 비율은 4배에서 자른다: (4 + 3) / 4


def test_factor_applies_only_to_remaining_unedited_cards_of_that_kind():
    cards = [card("c1", hours=10), card("c2", hours=10, text="SQL"), card("c3", hours=10, text="JPA", status="done"),
             card("c4", hours=10, text="SQLD", kind="cert")]
    v, by_id = view(cards, records={"x": record(10, 20), "y": record(10, 20)}, overrides={"c2": 7})
    assert [by_id[i].hours for i in ("c1", "c2", "c3", "c4")] == [14, 7, 10, 10]
    assert by_id["c1"].calibrated and by_id["c1"].base_hours == 10
    assert by_id["c2"].edited and not by_id["c2"].calibrated
    assert [(x.kind, x.count, x.factor) for x in v.calibrations] == [("study", 2, 1.4)]


def test_without_records_nothing_is_calibrated():
    v, by_id = view([card("c1", hours=10)])
    assert v.calibrations == [] and not by_id["c1"].calibrated and by_id["c1"].hours == 10


def test_range_narrows_with_records_and_disappears_for_edited_cards():
    def width(n, **kw):
        _, by_id = view([card("c1", hours=20)], records={str(i): record(10, 10) for i in range(n)}, **kw)
        return by_id["c1"].low, by_id["c1"].high
    assert width(0) == (10, 30)
    assert width(3) == (15, 25)
    assert width(30) == (18, 22)  # 최소 폭 ±10%
    assert width(0, overrides={"c1": 8}) == (8, 8)


def test_edited_hours_change_budget_prices_and_optimization():
    def numbers(**kw):
        v, _ = view([card("c1", hours=10)], **kw)
        return v.budget.needed, v.prices[0].current, v.optimization.best.hours
    before, after = numbers(), numbers(overrides={"c1": 50})
    assert [b - a for a, b in zip(before, after)] == [40, 40, 40]


def put_plan():
    get_store().put_saved(USER, saved("a", gaps=["Docker"]))
    get_store().put_plan(USER, Plan(cards=[card("c1", hours=10)]))


def patch(client, body, card_id="c1"):
    return client.patch(f"/api/plan/cards/{card_id}", json=body, headers=A)


def only(response, card_id="c1"):
    return next(c for c in response.json()["cards"] if c["id"] == card_id)


def test_edit_and_reset_through_api(client):
    put_plan()
    assert only(patch(client, {"hours": 30}))["hours"] == 30
    assert get_store().get_plan(USER).cards[0].hours == 10  # 처음 값은 남긴다
    assert only(patch(client, {"status": "doing"}))["hours"] == 30  # 옮겨도 고친 값이 유지된다
    assert only(patch(client, {"hours": None}))["hours"] == 10
    for bad in (0, 101, 1.5):
        assert patch(client, {"hours": bad}).status_code == 422


def test_edit_survives_on_fixed_cards(client):
    put_plan()
    got = patch(client, {"hours": 9}, "submit:a")
    assert only(got, "submit:a")["hours"] == 9


def test_actual_hours_are_recorded_only_for_done_cards(client):
    put_plan()
    assert patch(client, {"actual_hours": 5}).status_code == 409
    done = patch(client, {"status": "done", "actual_hours": 20})
    assert only(done)["actual_hours"] == 20
    assert get_store().get_plan(USER).records["c1"] == record(10, 20)
    patch(client, {"status": "doing"})
    assert get_store().get_plan(USER).records == {}


def test_old_saved_plan_still_opens():
    old = Plan.model_validate({"cards": [card("c1").model_dump()], "daily_hours": 3})
    assert old.overrides == {} and old.records == {}
