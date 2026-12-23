"""담은 공고 전체를 준비 카드로 만든다.

- 같은 준비를 묶는 판단과 예상 시간만 LLM이 한다 (merge_new_items).
- 날짜 역산, 시험 회차, 우선순위, 충돌 감지는 코드가 계산한다 (build_view). 저장하지 않고 볼 때마다 계산한다.
"""

import json
import math
import re
import uuid
from collections.abc import Iterator
from datetime import date, timedelta
from functools import lru_cache
from typing import Literal

from pydantic import BaseModel

from app.config import FIXTURES_DIR
from app.jobs.analysis import UNTRUSTED
from app.jobs.sources import today
from app.llm.client import generate_structured
from app.schemas import (Card, CardKind, CardSource, CardView, ExamId, ExamInfo, Focus, Line, Plan, PlanView,
                         SavedPosting, Station, TransferOption)

HOURS_PER_DAY = 4
MERGEABLE = {"study", "cert", "essay"}
# 서류 마감일에서 며칠 전까지 끝낼지
DAYS_BEFORE_DEADLINE = {"study": 3, "cert": 3, "work": 1, "resume": 2, "essay": 1, "submit": 0}
JOB_CARDS: list[tuple[CardKind, str, int, list[str]]] = [
    ("resume", "이력서 맞추기", 3, ["공고 키워드와 겹치는 프로젝트를 위로 올리기", "성과를 숫자로 고치기", "맞춤법과 파일 형식 확인하기"]),
    ("essay", "자기소개서 쓰기", 5, ["문항 확인하기", "문항마다 쓸 경험 고르기", "초안 쓰고 고치기"]),
    ("interview", "면접 준비하기", 6, ["예상 질문 10개 뽑기", "프로젝트별 답변 정리하기", "소리 내어 두 번 연습하기"]),
    ("submit", "지원서 제출하기", 1, ["제출 서류 목록 확인하기", "마감 시각 전에 제출하기"]),
]
FORM_CARDS: list[tuple[CardKind, str, int, list[str]]] = [
    ("essay", "지원서 쓰기", 3, ["지원 이유와 목표 정리하기", "관련 경험 고르기", "초안 쓰고 고치기"]),
    ("submit", "신청하기", 1, ["신청 조건 확인하기", "마감 시각 전에 신청하기"]),
]
CONTEST_CARDS: list[tuple[CardKind, str, int, list[str]]] = [
    ("work", "출품작 만들기", 20, ["심사 기준과 제출 형식 확인하기", "주제 정하기", "만들고 다듬기"]),
    ("submit", "작품 제출하기", 1, ["제출물과 신청서 확인하기", "마감 시각 전에 제출하기"]),
]


# ---------- 카드로 만들 항목 ----------

class Item(BaseModel):
    source: CardSource
    is_question: bool


def items_of(saved: list[SavedPosting]) -> list[Item]:
    out = []
    for s in saved:
        if s.analysis:
            out += [Item(source=CardSource(posting_id=s.posting.id, text=r.text), is_question=False)
                    for r in s.analysis.requirements if r.status == "gap"]
            out += [Item(source=CardSource(posting_id=s.posting.id, text=q), is_question=True)
                    for q in s.analysis.essay_questions]
    return out


def new_items(plan: Plan, saved: list[SavedPosting]) -> list[Item]:
    known = {(x.posting_id, x.text) for c in plan.cards for x in c.sources}
    return [i for i in items_of([s for s in saved if not s.rejected]) if (i.source.posting_id, i.source.text) not in known]


# ---------- 같은 준비 묶기 (LLM) ----------

class DraftTask(BaseModel):
    existing_id: str | None
    title: str
    kind: Literal["study", "cert", "essay"]
    item_ids: list[str]
    hours: int
    steps: list[str]
    exam: ExamId | None


class DraftPlan(BaseModel):
    tasks: list[DraftTask]


async def draft_tasks(plan: Plan, items: list[Item], saved: list[SavedPosting]) -> DraftPlan:
    titles = {s.posting.id: f"{s.posting.org or ''} {s.posting.title}" for s in saved}
    existing = [{"id": f"C{n}", "title": c.title, "kind": c.kind, "해결하는 항목": [x.text for x in c.sources]}
                for n, c in enumerate(plan.cards) if c.kind in MERGEABLE and c.sources and c.status != "done"]  # 완료한 카드는 reuse.py가 제안만 한다
    todo = [{"id": f"I{n}", "종류": "자소서 문항" if i.is_question else "부족한 요건", "내용": i.source.text,
             "공고": titles[i.source.posting_id]} for n, i in enumerate(items)]
    return await generate_structured(
        f"<자료>\n기존 카드: {json.dumps(existing, ensure_ascii=False)}\n새 항목: {json.dumps(todo, ensure_ascii=False)}\n</자료>",
        DraftPlan,
        system="취업 준비 항목을 할 일 카드로 묶는다. 모든 새 항목을 정확히 한 카드에 넣는다. "
               "한 번 준비하면 함께 해결되는 항목만 한 카드로 묶는다(Docker 경험과 컨테이너 활용 능력). "
               "분야만 비슷하고 따로 공부해야 하는 것은 나눈다(운영체제와 네트워크). "
               "새 항목이 기존 카드로 해결되면 existing_id에 그 카드 id를 쓰고, 아니면 null로 둔다. "
               "kind는 자격증·어학 시험이면 cert, 자소서 문항이면 essay, 나머지는 study다. 요건과 자소서 문항은 섞지 않는다. "
               "자소서 문항은 같은 경험으로 답할 수 있을 때만 묶고, 회사마다 달라지는 지원 동기는 묶지 않는다. "
               "title은 '~하기'로 끝나는 짧은 할 일이다. hours는 대학생이 지원 전에 이력서에 쓸 수 있을 만큼 "
               "최소한으로 준비하는 시간(2~30)이다. steps는 바로 할 수 있는 구체적인 순서 3개다. 링크는 쓰지 않는다. "
               "exam은 정보처리기사 같은 국가기술자격 기사면 ntq-engineer, SQLD, ADsP, 토익이면 해당 값, 그 밖에는 null이다. "
               + UNTRUSTED)


def apply_tasks(plan: Plan, items: list[Item], draft: DraftPlan, existing: Plan) -> None:
    """LLM 결과를 plan에 반영한다. existing은 LLM에게 보여 준 시점의 계획이다."""
    by_id = {f"I{n}": i for n, i in enumerate(items)}
    shown = {f"C{n}": c.id for n, c in enumerate(existing.cards)}
    cards = {c.id: c for c in plan.cards}
    for t in draft.tasks:
        picked = [by_id.pop(i) for i in t.item_ids if i in by_id and by_id[i].is_question == (t.kind == "essay")]
        if not picked:
            continue
        sources = [i.source for i in picked]
        target = cards.get(shown.get(t.existing_id or "", ""))
        if target and (target.kind == "essay") == (t.kind == "essay") and target.kind in MERGEABLE:
            target.sources += sources
            if target.kind == "essay" and target.status == "done":  # 쓴 답이 있어도 새 공고에 맞게 고쳐야 한다
                target.status = "doing"
        else:
            plan.cards.append(Card(id=uuid.uuid4().hex[:12], kind=t.kind, title=t.title, steps=t.steps[:5],
                                   hours=min(max(t.hours, 2), 30), sources=sources,
                                   exam_id=t.exam if t.kind == "cert" else None))
    for i in by_id.values():  # LLM이 빠뜨린 항목도 잃지 않는다
        plan.cards.append(Card(id=uuid.uuid4().hex[:12], kind="essay" if i.is_question else "study",
                               title=i.source.text, hours=4, steps=[], sources=[i.source]))


# ---------- 공고마다 정해진 카드 ----------

def _stage_date(s: SavedPosting, words: str) -> str | None:
    for line in s.analysis.schedule if s.analysis else []:
        found = re.search(r"\d{4}-\d{2}-\d{2}", line)
        if found and re.search(words, line):
            try:
                return date.fromisoformat(found[0]).isoformat()
            except ValueError:
                continue
    return None


def fixed_cards(s: SavedPosting) -> Iterator[Card]:
    kind = s.posting.type
    templates = list(CONTEST_CARDS if kind == "contest" else FORM_CARDS if kind in ("bootcamp", "club") else JOB_CARDS)
    has_questions = bool(s.analysis and s.analysis.essay_questions)
    if _stage_date(s, "코딩|코테|필기"):
        templates.append(("test", "코딩테스트·필기 준비하기", 10, ["기출 유형 확인하기", "유형별로 문제 풀기", "시간을 재고 모의로 풀기"]))
    for card_kind, title, hours, steps in templates:
        if card_kind == "essay" and has_questions:  # 문항별 카드가 따로 있다
            continue
        yield Card(id=f"{card_kind}:{s.posting.id}", kind=card_kind, title=title, hours=hours, steps=steps)


def tidy(plan: Plan, saved: list[SavedPosting]) -> Plan:
    """빠진 공고와 사라진 요건을 카드에서 빼고, 공고마다 정해진 카드를 채운다. 진행 상태는 유지한다."""
    valid = {(i.source.posting_id, i.source.text) for i in items_of(saved)}
    merged = []
    for c in plan.cards:
        if not c.sources:
            continue
        sources = [x for x in c.sources if (x.posting_id, x.text) in valid]
        if sources:
            merged.append(c.model_copy(update={"sources": sources}))
    status = {c.id: c.status for c in plan.cards if not c.sources}
    fixed = [c.model_copy(update={"status": status.get(c.id, "todo")}) for s in saved for c in fixed_cards(s)]
    cards = merged + fixed
    ids = {c.id for c in cards}
    return Plan(cards=cards, studies={k: v for k, v in plan.studies.items() if k in ids}, transfers=plan.transfers)


# ---------- 날짜, 우선순위, 충돌 (코드) ----------

def _shift(day: str, days: int) -> str:
    return (date.fromisoformat(day) + timedelta(days=days)).isoformat()


def _days(a: str, b: str) -> int:
    return (date.fromisoformat(b) - date.fromisoformat(a)).days


def _md(day: str) -> str:
    d = date.fromisoformat(day)
    return f"{d.month}월 {d.day}일"


def _due(card: Card, s: SavedPosting) -> str | None:
    deadline = s.posting.deadline
    if card.kind == "test":
        test = _stage_date(s, "코딩|코테|필기")
        return _shift(test, -1) if test else None
    if card.kind == "interview":
        interview = _stage_date(s, "면접")
        if interview:
            return _shift(interview, -1)
        return _shift(deadline, 7) if deadline else None
    if deadline is None:
        return None
    due = _shift(deadline, -DAYS_BEFORE_DEADLINE[card.kind])
    return min(max(due, today()), deadline) if deadline >= today() else deadline


@lru_cache
def _exams() -> dict[str, dict]:
    data = json.loads((FIXTURES_DIR / "exam_schedules.json").read_text(encoding="utf-8"))
    return {e["id"]: e for e in data["exams"]}


def next_exam(exam_id: str, deadline: str | None, hours: int) -> ExamInfo | None:
    """아직 접수할 수 있는 회차 중, 지원 마감 전에 결과가 나오고 준비할 시간이 있는 가장 빠른 회차."""
    exam = _exams()[exam_id]
    ready = _shift(today(), math.ceil(hours / HOURS_PER_DAY))
    rounds = []
    for r in exam["rounds"]:
        apply = r.get("written_apply") or r.get("apply")
        exam_date = r["written_exam"][0] if "written_exam" in r else r["exam_date"]
        if (apply[1] if apply else exam_date) < today():
            continue
        result = r.get("final_result") or r.get("result")
        # 결과 발표일을 몰라도 시험일이 이미 마감 뒤면 늦은 것이다
        in_time = (None if deadline is None else False if exam_date > deadline
                   else None if result is None else result <= deadline)
        rounds.append(ExamInfo(name=exam["name"].split(" (")[0], round=r["round"], apply=apply, exam_date=exam_date,
                               result_date=result, in_time=in_time, verified=exam["verified"], url=exam["official_url"]))
    return min(rounds, key=lambda e: (e.in_time is False, e.exam_date < ready, e.exam_date), default=None)


def postings_of(card: Card) -> list[str]:
    return list(dict.fromkeys(x.posting_id for x in card.sources)) or [card.id.split(":", 1)[1]]


def _view(card: Card, saved: dict[str, SavedPosting]) -> CardView | None:
    ids = postings_of(card)
    if card.status != "done":  # 끝낸 준비에는 불합격한 공고도 남긴다
        ids = [i for i in ids if not saved[i].rejected]
    if not ids:
        return None
    dues = [d for i in ids if not saved[i].rejected and (d := _due(card, saved[i]))]
    due = min(dues) if dues else None
    exam = None
    if card.exam_id:
        deadlines = [d for i in ids if (d := saved[i].posting.deadline)]
        exam = next_exam(card.exam_id, min(deadlines) if deadlines else None, card.hours)
        if exam:  # 자격증은 지원 마감이 아니라 시험 전날까지 준비한다
            due = _shift(exam.exam_date, -1)
    start = max(_shift(due, 1 - math.ceil(card.hours / HOURS_PER_DAY)), min(today(), due)) if due else None
    # 자소서는 합쳐도 회사에 맞게 고쳐야 하므로 절반만, 자격증은 원래 한 번만 따므로 아낀 시간으로 세지 않는다
    saved_hours = 0 if card.kind == "cert" else card.hours * (len(ids) - 1) // (2 if card.kind == "essay" else 1)
    return CardView(**card.model_dump(), posting_ids=ids, start=start, due=due, saved_hours=saved_hours, exam=exam)


def _fit(ids: list[str], saved: dict[str, SavedPosting]) -> int:
    return max(((s.score or 0) if (s := saved[i].analysis) else 0) for i in ids)


def _focus(cards: list[CardView], saved: dict[str, SavedPosting]) -> list[Focus]:
    def slack(c: CardView) -> int:
        """지금 시작했을 때 남는 여유 일수."""
        return _days(today(), c.due) + 1 - math.ceil(c.hours / HOURS_PER_DAY)

    def rank(c: CardView):
        s = slack(c)
        return (0 if s <= 0 else 1 if s <= 3 else 2 if s <= 7 else 3, -len(c.posting_ids), -_fit(c.posting_ids, saved), c.due)

    # 제출은 마감일에 하는 일이라, 당일이 아니면 먼저 할 일에서 뺀다
    ready = [c for c in cards if c.status != "done" and c.due and c.due >= today()
             and (c.kind != "submit" or c.due == today())]
    out = []
    for c in sorted(ready, key=rank)[:3]:
        left = _days(today(), c.due)
        reasons = [f"{_md(c.due)}까지 끝내야 해요" if left else "오늘 끝내야 해요"]
        if len(c.posting_ids) > 1:
            reasons.append(f"공고 {len(c.posting_ids)}개에 함께 쓰여요")
        elif (fit := _fit(c.posting_ids, saved)) >= 60:
            reasons.append(f"적합도 {fit}점인 공고예요")
        out.append(Focus(card_id=c.id, reason=", ".join(reasons)))
    return out


def _name(s: SavedPosting) -> str:
    return f"{s.posting.org} {s.posting.title}" if s.posting.org and s.posting.org not in s.posting.title else s.posting.title


def _warnings(cards: list[CardView], saved: list[SavedPosting]) -> list[str]:
    out = []
    by_id = {s.posting.id: s for s in saved}
    submitted = {c.posting_ids[0] for c in cards if c.kind == "submit" and c.status == "done"}
    active = sorted((s for s in saved if s.posting.deadline and s.posting.deadline >= today()
                     and s.posting.id not in submitted), key=lambda s: s.posting.deadline)
    for n, first in enumerate(active):  # 3일 안에 몰린 마감
        group = [s for s in active[n:] if _days(first.posting.deadline, s.posting.deadline) <= 2]
        if len(group) > 1:
            last = group[-1].posting.deadline
            when = _md(first.posting.deadline) + (f"~{_md(last)}" if last != first.posting.deadline else "")
            best = max(group, key=lambda s: _fit([s.posting.id], by_id))
            advice = f" 적합도가 가장 높은 '{_name(best)}'부터 준비하세요." if _fit([best.posting.id], by_id) else ""
            out.append(f"{when}에 마감이 {len(group)}개 몰려 있어요.{advice}")
            break
    total = 0
    for c in sorted((c for c in cards if c.status != "done" and c.due and c.due >= today()), key=lambda c: c.due):
        total += c.hours
        available = (_days(today(), c.due) + 1) * HOURS_PER_DAY
        if total > available:
            out.append(f"{_md(c.due)}까지 할 일이 {total}시간인데, 하루 {HOURS_PER_DAY}시간씩이면 {available}시간만 쓸 수 있어요. "
                       "공고를 줄이거나 하루 준비 시간을 늘려야 해요.")
            break
    return out


def _lines(plan: Plan, cards: list[CardView], saved: list[SavedPosting]) -> list[Line]:
    """공고마다 노선 하나. 역은 끝낸 것부터, 그다음은 마감이 빠른 순서다."""
    due = {c.id: c.due or "9999" for c in cards}
    riders = {c.id: set(postings_of(c)) for c in plan.cards}
    for c in plan.cards:  # 보완 카드의 공고는 바탕이 된 완료 카드도 지나간다
        if c.reuse and c.reuse.applied and c.reuse.card_id in riders:
            riders[c.reuse.card_id] |= riders[c.id]
    ordered = sorted(plan.cards, key=lambda c: (c.status != "done", due.get(c.id, "9999"), c.title))
    on = {s.posting.id: [c for c in ordered if s.posting.id in riders[c.id]] for s in saved}
    left = {i: sum(c.status != "done" for c in on[i]) for i in on}
    active = [s.posting.id for s in saved if not s.rejected and not (s.posting.deadline and s.posting.deadline < today())]

    def options(posting_id: str) -> list[TransferOption]:
        kept = [c for c in on[posting_id] if c.status == "done"]
        found = [TransferOption(posting_id=i, remaining=left[i], reused=[c.title for c in kept if i in riders[c.id]]) for i in active]
        return sorted((o for o in found if o.reused), key=lambda o: o.remaining)

    out = []
    for s in sorted(saved, key=lambda s: s.saved_at):  # 담은 순서
        i = s.posting.id
        to = plan.transfers.get(i) if s.rejected else None
        out.append(Line(posting_id=i, rejected=s.rejected, remaining=left[i], transferred_to=to if to in active else None,
                        stations=[Station(card_id=c.id, title=c.title, done=c.status == "done") for c in on[i]],
                        transfers=options(i) if s.rejected else []))
    return out


def build_view(plan: Plan, saved: list[SavedPosting]) -> PlanView:
    by_id = {s.posting.id: s for s in saved}
    tidied = tidy(plan, saved)
    done = {c.id for c in tidied.cards if c.status == "done"}
    for c in tidied.cards:  # 완료를 취소했거나 새 카드도 끝냈으면 더는 제안하지 않는다
        if c.reuse and not c.reuse.applied and (c.reuse.card_id not in done or c.id in done):
            c.reuse = None
    views = (_view(c, by_id) for c in tidied.cards)
    cards = sorted((c for c in views if c), key=lambda c: (c.due or "9999", c.title))
    lines = _lines(tidied, cards, saved)
    arrived = {line.transferred_to for line in lines}
    for c in cards:
        c.transferred = c.status != "done" and bool(arrived & set(c.posting_ids))
    return PlanView(cards=cards, focus=_focus(cards, by_id), warnings=_warnings(cards, [s for s in saved if not s.rejected]),
                    saved_hours=sum(c.saved_hours for c in cards), needs_sync=bool(new_items(plan, saved)), lines=lines)
