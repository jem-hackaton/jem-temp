"""남은 시간 안에 가장 많은 공고에 지원하려면 무엇을 준비할지 고른다 (ADR 0023). LLM은 쓰지 않는다.

공고를 마감이 빠른 순서로 보며 넣고 빼는 분기 한정이다. 지금까지 고른 공고는 모두 마감이 더 빠르거나 같으므로,
새 공고를 넣을 때는 '지금까지의 총 시간 + 새로 필요한 카드 시간 <= 그 공고 마감까지의 시간'만 보면
모든 마감의 누적 시간 조건이 지켜진다.
"""

import json
from dataclasses import dataclass

from app.config import FIXTURES_DIR
from app.schemas import Choice, Optimization, OptimizationExample

# 탐색 한도. 시간이 아니라 방문 횟수로 끊어 같은 입력이면 항상 같은 결과가 나온다
NODE_LIMIT = 40_000


@dataclass(frozen=True)
class Job:
    id: str
    days: int | None  # 오늘을 포함해 마감까지 쓸 수 있는 날. 마감일이 없으면 null
    cards: dict[str, int]  # 남은 카드 id -> 시간


def optimize(jobs: list[Job], daily: int) -> Optimization:
    jobs = sorted(jobs, key=lambda j: (j.days is None, j.days or 0, j.id))
    n = len(jobs)
    hours = {c: h for j in jobs for c, h in j.cards.items()}
    bit = {c: 1 << i for i, c in enumerate(sorted(hours))}
    weight = {bit[c]: h for c, h in hours.items()}
    masks = [sum(bit[c] for c in j.cards) for j in jobs]
    total = sum(hours.values())
    caps = [total if j.days is None else j.days * daily for j in jobs]

    def cost(mask: int) -> int:
        out = 0
        while mask:
            low = mask & -mask
            out += weight[low]
            mask ^= low
        return out

    # 한 공고만 쓰는 카드의 시간. 그 공고를 고르면 반드시 더 드는 최소 시간이다
    private = []
    for i, mask in enumerate(masks):
        others = 0
        for k, m in enumerate(masks):
            if k != i:
                others |= m
        private.append(cost(mask & ~others))

    def greedy() -> tuple[list[int], int, int]:
        picked, have, used = [], 0, 0
        for i in range(n):
            extra = cost(masks[i] & ~have)
            if used + extra <= caps[i]:
                picked.append(i)
                have |= masks[i]
                used += extra
        return picked, have, used

    first = greedy()
    best: tuple[int, int, list[int], int] = (-1, 0, [], 0)  # 공고 수, 시간, 고른 번호, 카드
    nodes = 0

    def search(i: int, picked: list[int], have: int, used: int) -> None:
        nonlocal best, nodes
        nodes += 1
        if nodes > NODE_LIMIT:
            return
        # 남은 공고에서 최대 몇 곳을 더 넣을 수 있는지와, 그때 최소 몇 시간이 더 드는지
        cheapest = sorted(private[k] for k in range(i, n) if used + private[k] <= caps[k])
        limit = caps[-1] if n else 0
        more, least = 0, 0
        for c in cheapest:
            if used + least + c > max(limit, total):
                break
            more, least = more + 1, least + c
        count = len(picked) + more
        # 같은 수·같은 시간이면 먼저 찾은 쪽(이른 마감을 고른 쪽)을 남긴다
        if count < best[0] or (count == best[0] and used + least >= best[1]):
            return
        if i == n:
            best = (len(picked), used, list(picked), have)
            return
        extra = cost(masks[i] & ~have)
        if used + extra <= caps[i]:
            picked.append(i)
            search(i + 1, picked, have | masks[i], used + extra)
            picked.pop()
        search(i + 1, picked, have, used)

    search(0, [], 0, 0)

    def choice(picked: list[int], have: int, used: int) -> Choice:
        ids: list[str] = []
        for i in picked:  # 카드는 마감이 빠른 공고의 것부터
            ids += [c for c in sorted(jobs[i].cards) if c not in ids]
        return Choice(posting_ids=[jobs[i].id for i in picked], card_ids=ids, hours=used)

    found = choice(best[2], best[3], best[1])
    base = choice(*first)
    # 한도에 걸려도 마감순보다 나쁜 결과는 내지 않는다
    if (len(base.posting_ids), -base.hours) > (len(found.posting_ids), -found.hours):
        found = base
    return Optimization(daily_hours=daily, candidates=n, by_deadline=base, best=found, exact=nodes <= NODE_LIMIT)


def example(daily: int) -> OptimizationExample:
    """fixtures/optimize_example.json의 예시 데이터. 마감은 날짜가 지나지 않게 남은 날로 적어 둔다."""
    data = json.loads((FIXTURES_DIR / "optimize_example.json").read_text(encoding="utf-8"))
    cards = {c["id"]: c for c in data["cards"]}
    jobs = [Job(p["id"], p["days_left"] + 1, {c: cards[c]["hours"] for c in p["cards"]}) for p in data["postings"]]
    return OptimizationExample(names={p["id"]: p["name"] for p in data["postings"]},
                               cards={c["id"]: f"{c['title']} ({c['hours']}시간)" for c in data["cards"]},
                               deadlines={p["id"]: p["days_left"] for p in data["postings"]},
                               result=optimize(jobs, daily))
