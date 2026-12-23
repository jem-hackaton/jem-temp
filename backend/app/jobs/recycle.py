"""불합격한 공고의 준비 되살리기: 무엇이 남았는지, 몇 시간만 더하면 어디에 지원할 수 있는지.

남은 시간과 추가 시간은 코드가 계산한다. LLM은 담지 않은 공고에 필요한 준비를 추정하고,
그중 끝낸 준비로 해결되는 것을 고르기만 한다.
"""

import json
import math
import re
from datetime import date

from pydantic import BaseModel

from app.jobs.analysis import UNTRUSTED, spec_items
from app.jobs.plan import build_view, common_cards, fixed_cards, postings_of, tidy
from app.jobs.sources import today, valid_day
from app.llm.client import generate_structured
from app.schemas import (Card, CardKind, KeptWork, NextPosting, NextTask, Plan, Posting, Recycle, SavedPosting, Spec)

# 다음 지원에 다시 쓸 수 있는 비율 (가정). 공통 준비는 그대로 쓰고, 회사에 맞춘 글과 면접은 절반만 센다
REUSE: dict[CardKind, float] = {"study": 1, "cert": 1, "test": 1, "essay": 0.5, "interview": 0.5, "work": 0, "submit": 0}
CANDIDATES = 12
RESULTS = 3
MIN_HOURS = 7  # 글과 면접 준비만 해도 드는 시간. 이만큼도 안 남은 공고는 보지 않는다
EMPLOYMENT = {"job", "intern", "intern_conversion", "intern_experience"}


def _done(plan: Plan, saved: list[SavedPosting]) -> list[Card]:
    return [c for c in tidy(plan, saved).cards if c.status == "done"]


def recycle(plan: Plan, saved: list[SavedPosting], posting_id: str) -> Recycle:
    works = [KeptWork(title=c.title, hours=c.hours, kept=c.hours if c.common_for else math.floor(c.hours * REUSE[c.kind]))
             for c in _done(plan, saved) if posting_id in postings_of(c)]
    works.sort(key=lambda w: -w.kept)
    return Recycle(spent_hours=sum(w.hours for w in works), kept_hours=sum(w.kept for w in works), works=works)


def _fits(p: Posting, hours: int, daily: int) -> bool:
    """오늘부터 마감일까지 하루 daily시간씩 준비해서 끝낼 수 있는지."""
    if valid_day(p.deadline) is None:
        return True
    days = (date.fromisoformat(p.deadline) - date.fromisoformat(today())).days + 1
    return hours <= days * daily


def _from_saved(plan: Plan, saved: list[SavedPosting], assets: list[Card]) -> list[NextPosting]:
    """이미 담은 공고는 내 일정에 남은 카드로 정확히 계산한다."""
    cards = build_view(plan, saved).cards
    out = []
    for s in saved:
        p = s.posting
        if s.rejected or (p.deadline and p.deadline < today()):
            continue
        reused = [c.title for c in assets if p.id in postings_of(c)]
        todo = [NextTask(title=c.title, hours=c.hours) for c in cards if p.id in c.posting_ids and c.status != "done"
                and not (c.exam and c.exam.in_time is False)]  # 마감 전에 딸 수 없는 자격증은 지원 준비로 세지 않는다
        if reused and todo:
            out.append(NextPosting(posting=p, saved=True, extra_hours=sum(t.hours for t in todo), reused=reused, todo=todo))
    return out


def candidates(postings: list[Posting], saved: list[SavedPosting], rejected: Posting, spec: Spec | None,
               assets: list[Card], daily: int) -> list[Posting]:
    """LLM에 보낼 공고를 글자 비교로 추린다."""
    known = {s.posting.id for s in saved}
    # "AI/ML 엔지니어"는 AI와 ML로 나눠 찾는다
    roles = [w.strip() for r in spec.desired_roles for w in re.sub("개발자|엔지니어|디자이너", "", r).split("/")] if spec else []
    words = [w for c in assets for x in c.sources for w in x.text.split()]
    terms = {t.lower() for t in [*rejected.tags, *roles, *(spec.skills if spec else []), *words] if len(t) > 1}
    hiring = rejected.type in EMPLOYMENT

    def score(p: Posting) -> int:
        text = " ".join([p.title, *p.tags]).lower()
        return sum(t in text for t in terms)
    same = [p for p in postings if p.id not in known and (p.type in EMPLOYMENT) == hiring
            and (hiring or p.type == rejected.type) and _fits(p, MIN_HOURS, daily) and score(p)]
    return sorted(same, key=lambda p: (-score(p), p.deadline or "9999"))[:CANDIDATES]


class DraftNeed(BaseModel):
    title: str
    hours: int
    done_id: str | None


class DraftNext(BaseModel):
    posting_id: str
    needs: list[DraftNeed]


class DraftNexts(BaseModel):
    postings: list[DraftNext]


async def next_postings(plan: Plan, saved: list[SavedPosting], rejected: SavedPosting, spec: Spec | None,
                        postings: list[Posting]) -> list[NextPosting]:
    done = _done(plan, saved)
    mine = [c for c in done if rejected.posting.id in postings_of(c) and c.sources and c.kind != "essay"]
    if not mine:  # 다시 쓸 공부가 없으면 어디든 처음부터 준비하는 것과 같다
        return []
    out = _from_saved(plan, saved, mine)
    found = candidates(postings, saved, rejected.posting, spec, mine, plan.daily_hours)
    if found:
        assets = {f"D{n}": c for n, c in enumerate(c for c in done if c.sources and c.kind != "essay")}
        by_id = {f"P{n}": p for n, p in enumerate(found)}
        data = [{"id": k, "title": p.title, "org": p.org, "type": p.type, "tags": p.tags,
                 "지원 자격": p.details.get("지원 자격")} for k, p in by_id.items()]
        finished = [{"id": k, "title": c.title, "해결한 요건": sorted({x.text for x in c.sources})} for k, c in assets.items()]
        draft = await generate_structured(
            "내 스펙:\n" + "\n".join(spec_items(spec).values() if spec else [])
            + f"\n\n끝낸 준비: {json.dumps(finished, ensure_ascii=False)}\n\n<자료>\n{json.dumps(data, ensure_ascii=False)}\n</자료>",
            DraftNexts,
            system="공고마다 지원하려면 꼭 필요한 핵심 역량 준비 1~4개를 적는다. 우대 사항과 자격증은 뺀다. 자격이 적혀 있으면 그것을, 없으면 직무와 기술 태그에서 "
                   "일반적으로 요구하는 것을 추정한다. 내 스펙으로 이미 충족한 것은 뺀다. "
                   "끝낸 준비가 그 역량을 직접 해결하면 done_id에 그 id를 쓴다. 분야만 비슷하면 null로 둔다. "
                   "끝낸 준비를 억지로 끼워 넣지 말고, 그 직무에서 실제로 쓰는 것만 적는다. "
                   "title은 '~하기'로 끝나는 짧은 할 일이고, hours는 대학생이 지원 전에 최소한으로 준비하는 시간(2~12)이다. "
                   "이력서, 자소서, 면접, 제출은 적지 않는다. 모든 공고를 빠짐없이 답한다. " + UNTRUSTED)
        my_ids = {c.id for c in mine}
        finished_ids = {c.id for c in done}
        for d in draft.postings:
            p = by_id.pop(d.posting_id, None)
            reused = list({n.done_id: assets[n.done_id] for n in d.needs if n.done_id in assets}.values())
            if p is None or not any(c.id in my_ids for c in reused):
                continue
            todo = [NextTask(title=n.title, hours=min(max(n.hours, 2), 12)) for n in d.needs if n.done_id not in assets]
            target = SavedPosting(posting=p, saved_at="")  # 끝낸 공통 준비는 다시 하지 않는다
            todo += [NextTask(title=c.title, hours=c.hours) for c in [*common_cards([target]), *fixed_cards(target)]
                     if c.id not in finished_ids]
            extra = sum(t.hours for t in todo)
            if _fits(p, extra, plan.daily_hours):
                out.append(NextPosting(posting=p, saved=False, extra_hours=extra, reused=[c.title for c in reused], todo=todo))
    # 담은 공고를 먼저, 그다음에는 조금만 더 하면 되는 순서로
    return sorted(out, key=lambda n: (not n.saved, n.extra_hours))[:RESULTS]
