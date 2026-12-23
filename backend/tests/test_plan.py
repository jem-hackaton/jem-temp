"""준비 일정: 같은 준비 합치기, 날짜 역산, 우선순위, 충돌 감지."""

import pytest

import app.jobs.plan as plan
from app.jobs.store import get_store
from app.schemas import Analysis, Card, CardSource, Plan, Posting, Requirement, SavedPosting, Trial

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


def saved(id="a", deadline="2027-01-20", gaps=(), questions=(), schedule=(), type="job", score=50) -> SavedPosting:
    return SavedPosting(
        posting=Posting(id=id, type=type, org=None, title=f"공고 {id}", deadline=deadline, tags=[], url=None,
                        apply_url=None, source="테스트", details={}),
        saved_at="2027-01-01",
        analysis=Analysis(summary="", basis="original", score=score, essay_questions=list(questions), schedule=list(schedule),
                          requirements=[Requirement(text=g, kind="required", status="gap", evidence=[]) for g in gaps]))


def card(id="c1", ids=("a",), hours=8, kind="study", text="Docker", **kw) -> Card:
    return Card(id=id, kind=kind, title=id, hours=hours, steps=[],
                sources=[CardSource(posting_id=i, text=text) for i in ids], **kw)


def view(cards, postings):
    v = plan.build_view(Plan(cards=cards), postings)
    return v, {c.id: c for c in v.cards}


def fake_llm(monkeypatch, *tasks):
    prompts = []

    async def generate(prompt, schema, system=None):
        prompts.append(prompt)
        return schema.model_validate({"tasks": [
            {"existing_id": None, "title": "할 일", "kind": "study", "item_ids": [], "hours": 8, "steps": [], "exam": None, **t}
            for t in tasks]})
    monkeypatch.setattr(plan, "generate_structured", generate)
    return prompts


def put(*items):
    for s in items:
        get_store().put_saved(USER, s)


# ---------- 합치기 ----------

def test_second_posting_merges_into_existing_card_and_keeps_status(client, monkeypatch):
    put(saved("a", gaps=["Docker 경험"]))
    fake_llm(monkeypatch, {"item_ids": ["I0"], "title": "Docker 익히기"})
    first = client.post("/api/plan/sync", headers=A).json()
    docker = next(c for c in first["cards"] if c["title"] == "Docker 익히기")
    client.patch(f"/api/plan/cards/{docker['id']}", json={"status": "doing"}, headers=A)

    put(saved("b", deadline="2027-01-10", gaps=["컨테이너 활용"]))
    assert client.get("/api/plan", headers=A).json()["needs_sync"]
    prompts = fake_llm(monkeypatch, {"item_ids": ["I0"], "existing_id": "C0"})
    second = client.post("/api/plan/sync", headers=A).json()
    merged = next(c for c in second["cards"] if c["id"] == docker["id"])
    assert "Docker 익히기" in prompts[0]
    assert (merged["posting_ids"], merged["status"], merged["saved_hours"]) == (["a", "b"], "doing", 8)
    assert merged["due"] == "2027-01-07"  # 더 빠른 b 마감 기준으로 당겨진다
    common = 6 // 2 + 4  # 공통 자소서와 면접도 두 번째 공고에서는 다시 하지 않는다
    assert (second["saved_hours"], second["needs_sync"]) == (8 + common, False)


def test_sync_without_new_items_does_not_call_llm(client, monkeypatch):
    put(saved("a"))
    prompts = fake_llm(monkeypatch)
    assert client.post("/api/plan/sync", headers=A).status_code == 200
    assert prompts == []


def test_items_the_llm_drops_or_mixes_become_own_cards(client, monkeypatch):
    put(saved("a", gaps=["Docker", "AWS"], questions=["지원 동기"]))
    # 요건 카드에 자소서 문항(I2)과 없는 번호를 섞고, AWS(I1)는 빠뜨린 응답
    fake_llm(monkeypatch, {"item_ids": ["I0", "I2", "I9"], "existing_id": "C7", "hours": 500})
    cards = client.post("/api/plan/sync", headers=A).json()["cards"]
    got = {c["title"]: (c["kind"], c["hours"], [x["text"] for x in c["sources"]]) for c in cards if c["sources"]}
    assert got == {"할 일": ("study", 30, ["Docker"]), "AWS": ("study", 4, ["AWS"]), "지원 동기": ("essay", 4, ["지원 동기"])}


def test_removing_posting_unmerges_and_drops_its_cards():
    _, cards = view([card(ids=("a", "b"))], [saved("a", gaps=["Docker"])])
    assert cards["c1"].posting_ids == ["a"] and cards["c1"].saved_hours == 0
    assert view([card(ids=("a", "b"))], [])[0].cards == []


def test_llm_failure_keeps_plan(client, monkeypatch):
    put(saved("a", gaps=["Docker"]))

    async def boom(*a, **k):
        raise RuntimeError
    monkeypatch.setattr(plan, "generate_structured", boom)
    assert client.post("/api/plan/sync", headers=A).status_code == 502
    assert client.get("/api/plan", headers=A).json()["needs_sync"]


# ---------- 회사와 상관없는 공통 준비 ----------

def test_finished_common_work_is_not_repeated_for_the_next_company(client):
    put(saved("a"))
    for kind in ("essay", "interview"):
        client.patch(f"/api/plan/cards/common:{kind}", json={"status": "done"}, headers=A)
    put(saved("b"), saved("camp", type="bootcamp"), saved("contest", type="contest"))
    v = client.get("/api/plan", headers=A).json()
    common = {c["id"]: c for c in v["cards"] if c["common_for"]}
    assert {c["status"] for c in common.values()} == {"done"} and len(common) == 2
    assert sorted(common["common:essay"]["posting_ids"]) == ["a", "b", "camp"]
    left = {x["posting_id"]: x["remaining"] for x in v["lines"]}
    assert left == {"a": 3, "b": 3, "camp": 2, "contest": 2}  # 회사마다 새로 할 것만 남는다


def test_common_question_joins_common_card_but_motive_does_not(client, monkeypatch):
    put(saved("a", questions=["협업 경험", "지원 동기"]))
    index = [c.id for c in plan.tidy(Plan(), get_store().list_saved(USER)).cards].index("common:essay")
    fake_llm(monkeypatch, {"item_ids": ["I0", "I1"], "existing_id": f"C{index}", "kind": "essay", "title": "문항 쓰기"})
    both = client.post("/api/plan/sync", headers=A).json()
    assert next(c for c in both["cards"] if c["id"] == "common:essay")["sources"] == []  # 지원 동기가 섞이면 넣지 않는다

    get_store().put_plan(USER, Plan())
    fake_llm(monkeypatch, {"item_ids": ["I0"], "existing_id": f"C{index}", "kind": "essay"}, {"item_ids": ["I1"], "kind": "essay", "title": "지원 동기 쓰기"})
    v = client.post("/api/plan/sync", headers=A).json()
    cards = {c["title"]: [x["text"] for x in c["sources"]] for c in v["cards"] if c["sources"]}
    assert cards == {"자소서 공통 문항 쓰기": ["협업 경험"], "지원 동기 쓰기": ["지원 동기"]}
    assert not v["needs_sync"]


# ---------- 카드 구성과 날짜 ----------

def test_plan_saved_before_resume_removal_still_loads():
    old = {"id": "resume:a", "kind": "resume", "title": "이력서 맞추기", "hours": 3, "steps": [], "status": "done"}
    kept = card().model_dump()
    assert [c.id for c in Plan.model_validate({"cards": [old, kept]}).cards] == ["c1"]


def test_fixed_cards_follow_posting_type():
    kinds = lambda **k: {c.kind for c in view([], [saved(**k)])[0].cards}  # noqa: E731
    assert kinds() == {"essay", "interview", "submit"}
    assert "essay:a" not in {c.id for c in view([], [saved(questions=["지원 동기"])])[0].cards}  # 문항별 카드가 따로 있다
    assert kinds(type="bootcamp") == {"essay", "submit"}
    assert kinds(type="contest") == {"work", "submit"}
    assert "test" in kinds(schedule=["코딩테스트: 2027-01-25"])


def test_dates_are_worked_back_from_deadline_and_stages():
    _, c = view([card(hours=9)], [saved("a", gaps=["Docker"], schedule=["면접: 2027-02-03", "코딩테스트: 2027-02-31"])])
    assert (c["c1"].start, c["c1"].due) == ("2027-01-15", "2027-01-17")  # 하루 4시간씩 3일
    assert c["submit:a"].due == "2027-01-20"
    assert c["interview:a"].due == "2027-02-02"


def test_tight_past_and_missing_deadlines():
    _, c = view([card()], [saved("a", deadline="2027-01-02", gaps=["Docker"])])
    assert (c["c1"].start, c["c1"].due) == ("2027-01-01", "2027-01-01")
    v, c = view([card()], [saved("a", deadline="2026-12-01", gaps=["Docker"])])
    assert c["c1"].due == "2026-12-01" and v.warnings == []
    assert "submit:a" not in [f.card_id for f in v.focus]
    v, c = view([card()], [saved("a", deadline=None, gaps=["Docker"])])
    assert (c["c1"].start, c["c1"].due, v.focus) == (None, None, [])


def test_cert_card_uses_next_exam_and_tells_if_too_late():
    _, c = view([card(kind="cert", exam_id="ntq-engineer")], [saved("a", gaps=["Docker"])])
    exam = c["c1"].exam
    assert (exam.apply, exam.in_time) == (["2027-01-18", "2027-01-21"], False)
    assert c["c1"].due == "2027-02-11"  # 이번 마감에는 못 맞추므로 시험 전날이 기준
    _, c = view([card(kind="cert", exam_id="toeic")], [saved("a", deadline="2027-02-01", gaps=["Docker"])])
    assert c["c1"].exam.in_time is True
    assert c["c1"].due < c["c1"].exam.exam_date  # 지원 마감이 더 늦어도 시험 전에 끝낸다


def test_same_certificate_is_not_counted_as_saved_time():
    _, c = view([card(kind="cert", ids=("a", "b"))], [saved("a", gaps=["Docker"]), saved("b", gaps=["Docker"])])
    assert c["c1"].saved_hours == 0


# ---------- 우선순위와 충돌 ----------

def test_focus_prefers_urgent_then_shared():
    v, _ = view([card("solo", text="A"), card("shared", ids=("a", "b"), text="B"), card("done", text="C", status="done")],
                [saved("a", gaps=["A", "B", "C"]), saved("b", gaps=["B"])])
    ids = [f.card_id for f in v.focus]
    assert ids[0] == "shared" and "done" not in ids and len(ids) == 3
    assert "공고 2개에 함께 쓰여요" in v.focus[0].reason


def test_warns_about_clustered_deadlines_and_recommends_best_fit():
    v, _ = view([], [saved("a", "2027-03-10", score=40), saved("b", "2027-03-12", score=80), saved("c", "2027-04-20")])
    assert v.warnings == ["3월 10일~3월 12일에 마감이 2개 몰려 있어요. 적합도가 가장 높은 '공고 b'부터 준비하세요."]


def test_warns_when_work_exceeds_available_time():
    v, _ = view([card(hours=30)], [saved("a", "2027-01-05", gaps=["Docker"])])
    assert "30시간" in v.warnings[0] and "8시간" in v.warnings[0]


def test_moving_unsaved_fixed_card_and_unknown_card(client):
    put(saved("a"))
    r = client.patch("/api/plan/cards/submit:a", json={"status": "done"}, headers=A)
    assert next(c for c in r.json()["cards"] if c["id"] == "submit:a")["status"] == "done"
    assert client.patch("/api/plan/cards/nope", json={"status": "done"}, headers=A).status_code == 404


def test_missing_table_is_explained(client, monkeypatch):
    from postgrest import APIError

    def boom(user):
        raise APIError({"message": "no table", "code": "PGRST205", "hint": None, "details": None})
    monkeypatch.setattr(get_store(), "get_plan", boom)
    r = client.get("/api/plan", headers=A)
    assert r.status_code == 503 and "schema.sql" in r.json()["detail"]


# ---------- 시간 가격표 ----------

def prices(v):
    return {p.posting_id: p for p in v.prices}


def test_shared_work_counts_once_and_finishing_it_discounts_every_posting():
    two = [saved("a", gaps=["Docker"]), saved("b", gaps=["Docker"])]
    before, _ = view([card(ids=("a", "b"))], two)
    company = 2 + 1  # 지원 동기, 제출. 회사별 면접은 합격한 뒤의 일이다
    full = 8 + 6 + company  # Docker, 공통 자소서
    assert [(p.full, p.discount, p.current, p.interview_hours) for p in before.prices] == [(full, 0, full, 4 + 2)] * 2
    assert before.budget.needed == 8 + 6 + company * 2  # 함께 쓰는 카드는 한 번만

    after, _ = view([card(ids=("a", "b"), status="done")], two)
    assert [(p.discount, p.current, p.discounted) for p in after.prices] == [(8, full - 8, ["c1"])] * 2
    assert after.budget.needed == before.budget.needed - 8


def test_rejected_and_closed_postings_leave_prices_and_budget():
    gone = [saved("b", gaps=["AWS"]), saved("c", "2026-12-01", gaps=["SQL"])]
    gone[0].rejected = True
    v, _ = view([card(ids=("b", "c"), text="AWS")], [saved("a"), *gone])
    assert [p.posting_id for p in v.prices] == ["a"]
    assert v.budget.needed == prices(v)["a"].current
    assert (v.budget.until, v.budget.available) == ("2027-01-20", 20 * 4)  # 오늘 포함
    assert v.budget.balance == 80 - v.budget.needed


def test_reduced_card_is_discounted_only_once():
    from app.schemas import Reuse
    reuse = Reuse(card_id="base", match="partial", reason="", title="보완", hours=3, steps=[], applied=True)
    base = card("base", ids=("a",), status="done", text="Docker")
    v, _ = view([base, card("more", ids=("b",), hours=3, text="Compose", reuse=reuse)],
                [saved("a", gaps=["Docker"]), saved("b", gaps=["Compose"])])
    b = prices(v)["b"]
    assert [i.hours for i in b.items if i.card_id == "more"] == [3] and b.discount == 0


def test_no_deadline_means_no_balance():
    v, _ = view([], [saved("a", deadline=None)])
    assert (v.budget.until, v.budget.available, v.budget.balance) == (None, None, None) and v.budget.needed > 0


def test_daily_hours_recalculates_balance_and_warnings(client):
    put(saved("a", deadline="2027-01-04"))
    get = lambda h: client.patch("/api/plan", json={"daily_hours": h}, headers=A).json()  # noqa: E731
    low, high = get(1), get(8)
    assert (low["budget"]["available"], high["budget"]["available"]) == (4, 32)
    assert low["budget"]["balance"] < 0 < high["budget"]["balance"]
    assert any("하루 1시간" in w for w in low["warnings"]) and not high["warnings"]
    assert client.get("/api/plan", headers=A).json()["budget"]["daily_hours"] == 8
    assert client.patch("/api/plan", json={"daily_hours": 9}, headers=A).status_code == 422


def test_cards_without_dates_follow_preparation_order_and_show_the_company():
    a = saved("a", deadline=None, gaps=["Docker"])
    a.posting.org = "아이펠"
    v, c = view([card()], [a])
    order = [x.kind for x in v.cards]
    assert order == ["study", "essay", "essay", "submit", "interview", "interview"]
    assert c["submit:a"].title == "아이펠 지원서 제출하기"
    assert c["common:essay"].title == "자소서 공통 문항 쓰기" and c["c1"].title == "c1"


# ---------- 시뮬레이션 결과로 먼저 할 일 고르기 ----------

def trial(ids, rank, worst=None, change=5.0) -> Trial:
    return Trial(card_ids=list(ids), rank_before=19, rank=rank, worst=worst or rank, score_change=change)


def focused(cards, postings, trials, daily=4):
    v = plan.build_view(Plan(cards=cards, trials={"a": trials}, daily_hours=daily), postings)
    return {f.card_id: f.reason for f in v.focus}, [f.card_id for f in v.focus]


def test_focus_puts_the_best_simulated_combo_first():
    cards = [card("x"), card("y"), card("z"), card("w", ids=("a", "b"))]
    reasons, order = focused(cards, [saved("a", gaps=["Docker"]), saved("b", gaps=["Docker"])], [trial("z", 16), trial("yz", 13)])
    assert set(order[:2]) == {"y", "z"}
    assert "다른 준비와 함께 하면 서류 19위가 13위로" in reasons["y"]


def test_simulated_combo_does_not_beat_an_urgent_deadline():
    cards = [card("x"), card("urgent", ids=("b",))]
    _, order = focused(cards, [saved("a", deadline="2027-02-20", gaps=["Docker"]), saved("b", deadline="2027-01-06", gaps=["Docker"])], [trial("x", 10)])
    assert "urgent" in order and ("x" not in order or order.index("urgent") < order.index("x"))


def test_simulated_pick_prefers_less_time_when_rank_ranges_overlap():
    cards = [card("x", hours=5), card("y", hours=4), card("z", hours=6)]

    def picked(*trials, daily=4, deadline="2027-02-20", done=()):
        mine = [c.model_copy(update={"status": "done"}) if c.id in done else c for c in cards]
        v = plan.build_view(Plan(cards=mine, daily_hours=daily), [saved("a", deadline=deadline, gaps=["Docker"])])
        return set(plan._picks({"a": list(trials)}, v.cards, [saved("a", deadline=deadline, gaps=["Docker"])], daily))
    both, every, one = trial("xy", 13), trial("xyz", 12, worst=13), trial("x", 13, worst=14)
    assert picked(both, every, one) == {"x", "y"}  # x만 하면 한 번 범위를 벗어났다
    assert picked(both, trial("xyz", 8, worst=9), one) == {"x", "y", "z"}  # 확실히 더 좋으면 시간이 더 들어도 고른다
    assert picked(both, every, one, daily=1, deadline="2027-01-05") == {"x"}  # 5시간뿐이면 x만 된다
    assert picked(both, trial("xyz", 12), done=("z",)) == {"x", "y", "z"}  # 이미 끝낸 준비는 시간을 세지 않는다
    assert picked(trial(["x", "gone"], 5)) == set()  # 사라진 카드가 든 조합은 쓰지 않는다


def test_tidy_keeps_trials_only_for_saved_postings():
    tidied = plan.tidy(Plan(trials={"a": [trial("x", 5)], "gone": [trial("x", 5)]}), [saved("a")])
    assert set(tidied.trials) == {"a"}
