"""준비 시간 최적화: 전부 따져 본 결과와 같은지, 빠른지, 일정 응답에 담기는지."""

import random
import time
from itertools import combinations

import pytest

import app.jobs.plan as plan
from app.jobs.optimize import Job, example, optimize
from app.schemas import Plan
from tests.test_plan import card, saved


def brute(jobs, daily):
    """모든 조합을 따져 (공고 수 최대, 시간 최소, 이른 마감 우선)인 것을 찾는다."""
    order = sorted(jobs, key=lambda j: (j.days is None, j.days or 0, j.id))
    for size in range(len(order), -1, -1):
        found = []
        for picked in combinations(range(len(order)), size):
            chosen = [order[i] for i in picked]
            cards = {c: h for j in chosen for c, h in j.cards.items()}
            ok = all(sum({c: h for k in chosen if k.days is not None and k.days <= j.days for c, h in k.cards.items()}.values())
                     <= j.days * daily for j in chosen if j.days is not None)
            if ok:
                found.append((sum(cards.values()), picked))
        if found:
            hours, picked = min(found)
            return [order[i].id for i in picked], hours


def random_jobs(rng, count, pool):
    hours = {f"c{i}": rng.randint(1, 9) for i in range(pool)}
    return [Job(f"p{i}", rng.choice([None, *range(1, 12)]),
                {c: hours[c] for c in rng.sample(sorted(hours), rng.randint(0, min(4, pool)))}) for i in range(count)]


@pytest.mark.parametrize("seed", range(400))
def test_matches_brute_force(seed):
    rng = random.Random(seed)
    jobs, daily = random_jobs(rng, rng.randint(0, 8), rng.randint(1, 9)), rng.randint(1, 8)
    got = optimize(jobs, daily)
    assert (got.best.posting_ids, got.best.hours) == brute(jobs, daily)
    assert got.exact and len(got.best.posting_ids) >= len(got.by_deadline.posting_ids)
    assert optimize(list(reversed(jobs)), daily) == got


@pytest.mark.parametrize("count,pool", [(30, 40), (80, 60), (200, 300)])
def test_large_input_finishes_within_a_second(count, pool):
    jobs = random_jobs(random.Random(count), count, pool)
    started = time.perf_counter()
    got = optimize(jobs, 3)
    assert time.perf_counter() - started < 1
    assert len(got.best.posting_ids) >= len(got.by_deadline.posting_ids)


def test_example_beats_deadline_order_and_shows_no_difference_when_time_is_enough():
    tight, roomy = example(2).result, example(8).result
    assert (len(tight.by_deadline.posting_ids), len(tight.best.posting_ids)) == (2, 3)
    assert tight.best.posting_ids == ["b", "c", "d"] and tight.best.hours == 16
    assert roomy.best == roomy.by_deadline and len(roomy.best.posting_ids) == 4


def test_plan_view_skips_interview_cards_and_submitted_postings(monkeypatch):
    monkeypatch.setattr(plan, "today", lambda: "2027-01-01")
    postings = [saved("a"), saved("b")]
    view = plan.build_view(Plan(cards=[card("submit:b", ids=(), kind="submit", hours=1, status="done")], daily_hours=8), postings)
    got = view.optimization
    assert got.candidates == 1 and got.best.posting_ids == ["a"]
    assert not any(c.startswith("interview") or c == "common:interview" for c in got.best.card_ids)


def test_example_endpoint(client):
    body = client.get("/api/plan/optimize/example?daily_hours=2", headers={"X-User-Id": "u"}).json()
    assert len(body["result"]["best"]["posting_ids"]) == 3
    assert client.get("/api/plan/optimize/example?daily_hours=9", headers={"X-User-Id": "u"}).status_code == 422
