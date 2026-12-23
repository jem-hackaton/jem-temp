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
from app.jobs import calibrate
from app.jobs.analysis import UNTRUSTED
from app.jobs.optimize import Job, optimize
from app.jobs.sources import today, valid_day
from app.llm.client import generate_structured
from app.schemas import (Budget, Card, CardKind, CardSource, CardView, ExamId, ExamInfo, Focus, Line, Plan, PlanView,
                         Price, PriceItem, SavedPosting, Station, Study, StudyToday, TransferOption, Trial)

MERGEABLE = {"study", "cert", "essay"}
# 서류 마감일에서 며칠 전까지 끝낼지
DAYS_BEFORE_DEADLINE = {"study": 3, "cert": 3, "work": 1, "essay": 1, "submit": 0}
# 날짜가 같거나 없을 때 준비하는 순서
STEP: dict[CardKind, int] = {"study": 0, "cert": 0, "essay": 1, "work": 1, "submit": 2, "test": 3, "interview": 4}
# 회사와 상관없이 한 번만 준비하면 모든 지원에 다시 쓰는 카드. 노선도의 공통 노선이 된다
COMMON_CARDS: list[tuple[CardKind, str, int, list[str]]] = [
    ("essay", "자소서 공통 문항 쓰기", 6, ["성장 과정과 가치관", "팀에서 협업하고 갈등을 해결한 경험", "어려운 문제를 해결한 경험", "강점과 약점"]),
    ("interview", "면접 공통 답변 준비하기", 4, ["1분 자기소개 만들기", "프로젝트 설명 정리하기", "강점과 약점 답변 연습하기"]),
]
# 회사마다 새로 해야 하는 카드
JOB_CARDS: list[tuple[CardKind, str, int, list[str]]] = [
    ("essay", "지원 동기 쓰기", 2, ["회사와 직무 조사하기", "지원 동기 쓰기", "공통 문항을 글자 수에 맞게 고치기"]),
    ("interview", "회사별 면접 준비하기", 2, ["회사와 서비스 조사하기", "예상 질문 5개에 답하기"]),
    ("submit", "지원서 제출하기", 1, ["제출 서류 목록 확인하기", "마감 시각 전에 제출하기"]),
]
FORM_CARDS: list[tuple[CardKind, str, int, list[str]]] = [
    ("essay", "지원 동기 쓰기", 1, ["지원 이유와 목표 정리하기", "공통 문항을 양식에 맞게 고치기"]),
    ("submit", "신청하기", 1, ["신청 조건 확인하기", "마감 시각 전에 신청하기"]),
]
CONTEST_CARDS: list[tuple[CardKind, str, int, list[str]]] = [
    ("work", "출품작 만들기", 20, ["심사 기준과 제출 형식 확인하기", "주제 정하기", "만들고 다듬기"]),
    ("submit", "작품 제출하기", 1, ["제출물과 신청서 확인하기", "마감 시각 전에 제출하기"]),
]


# 회사마다 새로 준비해야 하는 것. 공통 준비나 완료한 준비로 해결했다고 보지 않는다
COMPANY_ONLY = re.compile(r"지원\s*(동기|이유|한\s*이유|하게\s*된|하신)|지원한\s*동기|입사|포부|회사|당사|귀사|자사")


# ---------- 카드로 만들 항목 ----------

class Item(BaseModel):
    source: CardSource
    is_question: bool


def items_of(saved: list[SavedPosting]) -> list[Item]:
    out = []
    for s in saved:
        if s.analysis:
            out += [Item(source=CardSource(posting_id=s.posting.id, text=r.text, linked=s.rejected), is_question=False)
                    for r in s.analysis.requirements if r.status == "gap"]
            out += [Item(source=CardSource(posting_id=s.posting.id, text=q), is_question=True)
                    for q in s.analysis.essay_questions]
    return out


def new_items(plan: Plan, saved: list[SavedPosting]) -> list[Item]:
    known = {(x.posting_id, x.text) for c in plan.cards for x in c.sources}
    rejected = {s.posting.id for s in saved if s.rejected}
    # 불합격한 공고의 요건도 카드에 이어야 반복해서 부족했던 준비를 찾는다. 문항은 다시 쓸 일이 없어 뺀다
    return [i for i in items_of(saved) if (i.source.posting_id, i.source.text) not in known
            and not (i.is_question and i.source.posting_id in rejected)]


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


def topics(card: Card) -> list[str]:
    """카드가 해결하는 항목. 자소서 공통 카드는 미리 정한 문항 주제도 해결한다."""
    return (card.steps if card.common_for and card.kind == "essay" else []) + [x.text for x in card.sources]


async def draft_tasks(plan: Plan, items: list[Item], saved: list[SavedPosting]) -> DraftPlan:
    titles = {s.posting.id: f"{s.posting.org or ''} {s.posting.title}" for s in saved}
    existing = [{"id": f"C{n}", "title": c.title, "kind": c.kind, "해결하는 항목": topics(c)}
                for n, c in enumerate(plan.cards) if c.kind in MERGEABLE and topics(c) and c.status != "done"]  # 완료한 카드는 reuse.py가 제안만 한다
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
               "자소서 문항은 같은 경험으로 답할 수 있을 때만 묶는다. 성장 과정, 협업, 문제 해결, 강점처럼 어느 회사에나 쓰는 문항은 "
               "'자소서 공통 문항' 카드에 넣고, 회사마다 달라지는 지원 동기와 입사 후 포부는 묶지 않는다. "
               "title은 '~하기'로 끝나는 짧은 할 일이다. hours는 대학생이 지원 전에 이력서에 쓸 수 있을 만큼 "
               "최소한으로 준비하는 시간(2~30)이다. steps는 바로 할 수 있는 구체적인 순서 3개다. 링크는 쓰지 않는다. "
               "exam은 정보처리기사 같은 국가기술자격 기사면 ntq-engineer, SQLD, ADsP, 토익이면 해당 값, 그 밖에는 null이다. "
               + UNTRUSTED)


# 자격증을 부르는 말. 스펙, 공고, 카드에서 같은 시험인지 가릴 때 쓴다
EXAM_WORDS: dict[ExamId, tuple[str, ...]] = {
    "ntq-engineer": ("정보처리기사",),
    "sqld": ("sqld", "sql 개발자"),
    "adsp": ("adsp", "데이터분석 준전문가"),
    "toeic": ("토익", "toeic"),
    "security-engineer": ("정보보안기사",),
    "bigdata-engineer": ("빅데이터분석기사",),
    "linux-master-2": ("리눅스마스터",),
    "network-2": ("네트워크관리사",),
    "istqb-ctfl": ("istqb", "ctfl"),
    "aws-ccp": ("cloud practitioner", "aws ccp"),
    "aws-saa": ("solutions architect associate", "certified solutions architect", "aws saa"),
    "aws-dva": ("aws certified developer", "aws developer associate", "aws dva"),
    "aws-aif": ("aws certified ai practitioner", "aws ai practitioner"),
    "azure-900": ("az-900", "azure fundamentals"),
    "gcp-ace": ("associate cloud engineer",),
    "cka": ("cka", "certified kubernetes administrator"),
    "ckad": ("ckad", "certified kubernetes application developer"),
    "terraform": ("terraform associate",),
}


def exams_in(text: str) -> list[ExamId]:
    """글에 이름이 나온 시험. 띄어쓰기는 무시하고, 영문은 단어 단위로 본다 (CKA가 CKAD에 걸리지 않게)."""
    def named(word: str) -> bool:
        return bool(re.search(r"(?<![a-z0-9])" + r"\s*".join(map(re.escape, word.replace(" ", ""))) + r"(?![a-z0-9])", text.lower()))
    return [i for i, words in EXAM_WORDS.items() if any(map(named, words))]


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
        if target and (target.kind == "essay") == (t.kind == "essay") and target.kind in MERGEABLE and topics(target) \
                and not (target.common_for and any(COMPANY_ONLY.search(x.text) for x in sources)):
            target.sources += sources
            if target.kind == "essay" and target.status == "done":  # 쓴 답이 있어도 새 공고에 맞게 고쳐야 한다
                target.status = "doing"
        else:
            # AI에게는 시험 일부만 알려 주므로, 이름이 나온 시험은 코드가 찾는다
            named = exams_in(" ".join([t.title, *(x.text for x in sources)]))
            exam = t.exam if not named or t.exam in named else named[0]
            plan.cards.append(Card(id=uuid.uuid4().hex[:12], kind=t.kind, title=t.title, steps=t.steps[:5],
                                   hours=min(max(t.hours, 2), 30), sources=sources,
                                   exam_id=exam if t.kind == "cert" else None))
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


def common_kinds(s: SavedPosting) -> set[str]:
    return set() if s.posting.type == "contest" else {"essay"} if s.posting.type in ("bootcamp", "club") else {"essay", "interview"}


def common_cards(saved: list[SavedPosting]) -> Iterator[Card]:
    for kind, title, hours, steps in COMMON_CARDS:
        ids = [s.posting.id for s in saved if kind in common_kinds(s)]
        if ids:
            yield Card(id=f"common:{kind}", kind=kind, title=title, hours=hours, steps=steps, common_for=ids)


def tidy(plan: Plan, saved: list[SavedPosting]) -> Plan:
    """빠진 공고와 사라진 요건을 카드에서 빼고, 공고마다 정해진 카드를 채운다. 진행 상태는 유지한다."""
    valid = {(i.source.posting_id, i.source.text) for i in items_of(saved)}
    ids = {s.posting.id for s in saved}
    rejected = {s.posting.id for s in saved if s.rejected}
    # 불합격을 취소한 공고의 요건은 다시 준비할 것으로 센다
    sources = {c.id: [x if x.posting_id in rejected else x.model_copy(update={"linked": False})
                      for x in c.sources if (x.posting_id, x.text) in valid or (c.recommended and x.posting_id in ids)]
               for c in plan.cards}
    merged = [c.model_copy(update={"sources": sources[c.id]}) for c in plan.cards if sources[c.id] and not c.common_for]
    status = {c.id: c.status for c in plan.cards}
    fixed = [*common_cards(saved), *(c for s in saved for c in fixed_cards(s))]
    cards = merged + [c.model_copy(update={"status": status.get(c.id, "todo"), "sources": sources.get(c.id, [])}) for c in fixed]
    card_ids = {c.id for c in cards}
    return Plan(cards=cards, studies={k: v for k, v in plan.studies.items() if k in card_ids}, transfers=plan.transfers,
                daily_hours=plan.daily_hours, overrides=plan.overrides, records=plan.records, done_at=plan.done_at,
                trials={k: v for k, v in plan.trials.items() if k in ids},
                keywords=plan.keywords)


# ---------- 날짜, 우선순위, 충돌 (코드) ----------

def _shift(day: str, days: int) -> str:
    return (date.fromisoformat(day) + timedelta(days=days)).isoformat()


def _days(a: str, b: str) -> int:
    return (date.fromisoformat(b) - date.fromisoformat(a)).days


def _md(day: str) -> str:
    d = date.fromisoformat(day)
    return f"{d.month}월 {d.day}일"


def _due(card: Card, s: SavedPosting) -> str | None:
    deadline = valid_day(s.posting.deadline)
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


def anytime(exam_id: str) -> bool:
    """정기 회차 없이 원하는 날을 골라 보는 시험."""
    return _exams()[exam_id].get("always", False)


def next_exam(exam_id: str, deadline: str | None, days: int) -> ExamInfo | None:
    """아직 접수할 수 있는 회차 중, 지원 마감 전에 결과가 나오고 준비할 시간이 있는 가장 빠른 회차."""
    exam = _exams()[exam_id]
    ready = _shift(today(), days)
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
    if card.common_for:
        return card.common_for
    if not card.sources:
        return [card.id.split(":", 1)[1]]
    return list(dict.fromkeys(x.posting_id for x in card.sources if not x.linked))


def _titled(card: Card, saved: dict[str, SavedPosting]) -> str:
    """회사마다 새로 하는 카드는 제목에 회사 이름을 붙인다. 저장하는 제목은 그대로 둔다."""
    ids = postings_of(card)
    own = not card.sources or (card.kind == "essay" and any(COMPANY_ONLY.search(x.text) for x in card.sources))
    if card.common_for or len(ids) != 1 or not own or not saved[ids[0]].posting.org:
        return card.title
    name = saved[ids[0]].posting.org
    return card.title if name in card.title else f"{name} {card.title}"


def _view(card: Card, saved: dict[str, SavedPosting], daily: int) -> CardView | None:
    ids = postings_of(card)
    if card.status != "done":  # 끝낸 준비에는 불합격한 공고도 남긴다
        ids = [i for i in ids if not saved[i].rejected]
    if not ids:
        return None
    dues = [d for i in ids if not saved[i].rejected and (d := _due(card, saved[i]))]
    due = min(dues) if dues else None
    days = math.ceil(card.hours / daily)
    exam = None
    if card.exam_id:
        deadlines = [d for i in ids if (d := valid_day(saved[i].posting.deadline))]
        exam = next_exam(card.exam_id, min(deadlines) if deadlines else None, days)
        if exam:  # 자격증은 지원 마감이 아니라 시험 전날까지 준비한다
            due = _shift(exam.exam_date, -1)
    start = max(_shift(due, 1 - days), min(today(), due)) if due else None
    # 자소서는 합쳐도 회사에 맞게 고쳐야 하므로 절반만, 자격증은 원래 한 번만 따므로 아낀 시간으로 세지 않는다
    saved_hours = 0 if card.kind == "cert" else card.hours * (len(ids) - 1) // (2 if card.kind == "essay" else 1)
    return CardView(**card.model_dump(), posting_ids=ids, start=start, due=due, saved_hours=saved_hours, exam=exam)


def _fit(ids: list[str], saved: dict[str, SavedPosting]) -> int:
    return max(((s.score or 0) if (s := saved[i].analysis) else 0) for i in ids)


OPEN_DAYS = 14  # 마감일이 없는 공고에 쓸 수 있다고 보는 날


def hours_until(s: SavedPosting, daily: int) -> int:
    """이 공고의 마감까지 준비할 수 있는 시간."""
    d = valid_day(s.posting.deadline)
    return max(_days(today(), d) + 1 if d else OPEN_DAYS, 0) * daily


def _picks(trials: dict[str, list[Trial]], cards: list[CardView], saved: list[SavedPosting], daily: int) -> dict[str, Trial]:
    """시뮬레이션에서 본 조합 가운데 공고마다 가장 좋은 것. 카드 id -> 그 카드가 든 조합.

    남은 시간 안에 끝낼 수 있는 것만 본다. 3번 모두 가장 좋은 조합의 순위 범위 안에 든 것은 같은 순위로 보고, 남은 시간이 가장 적은 것을 고른다.
    """
    left = {c.id: c.hours if c.status != "done" else 0 for c in cards}
    out: dict[str, Trial] = {}
    for s in saved:
        fits = [(sum(left[i] for i in t.card_ids), t) for t in trials.get(s.posting.id, []) if all(i in left for i in t.card_ids)]
        fits = [(h, t) for h, t in fits if h <= hours_until(s, daily)]
        if not fits:
            continue
        top = min(fits, key=lambda x: (x[1].rank, x[0]))[1]
        best = min((x for x in fits if x[1].worst <= top.worst), key=lambda x: (x[0], x[1].rank))[1]
        for i in best.card_ids:
            if i not in out or best.rank_before - best.rank > out[i].rank_before - out[i].rank:
                out[i] = best
    return out


def _focus(cards: list[CardView], saved: dict[str, SavedPosting], daily: int, picks: dict[str, Trial]) -> list[Focus]:
    def slack(c: CardView) -> int:
        """지금 시작했을 때 남는 여유 일수."""
        return _days(today(), c.due) + 1 - math.ceil(c.hours / daily)

    def rank(c: CardView):
        s = slack(c)
        return (0 if s <= 0 else 1 if s <= 3 else 2 if s <= 7 else 3, c.id not in picks, -len(c.posting_ids), -_fit(c.posting_ids, saved), c.due)

    # 제출은 마감일에 하는 일이라, 당일이 아니면 먼저 할 일에서 뺀다
    ready = [c for c in cards if c.status != "done" and c.due and c.due >= today()
             and (c.kind != "submit" or c.due == today())]
    out = []
    for c in sorted(ready, key=rank)[:3]:
        left = _days(today(), c.due)
        reasons = [f"{_md(c.due)}까지 끝내야 해요" if left else "오늘 끝내야 해요"]
        if t := picks.get(c.id):
            how = "다른 준비와 함께 하면" if len(t.card_ids) > 1 else "이 준비로"
            reasons.append(f"취업 시뮬레이션에서 {how} 서류 {t.rank_before}위가 {t.rank}위로 올랐어요")
        elif len(c.posting_ids) > 1:
            reasons.append(f"공고 {len(c.posting_ids)}개에 함께 쓰여요")
        elif (fit := _fit(c.posting_ids, saved)) >= 60:
            reasons.append(f"적합도 {fit}점인 공고예요")
        out.append(Focus(card_id=c.id, reason=", ".join(reasons)))
    return out


def _name(s: SavedPosting) -> str:
    return f"{s.posting.org} {s.posting.title}" if s.posting.org and s.posting.org not in s.posting.title else s.posting.title


def _warnings(cards: list[CardView], saved: list[SavedPosting], daily: int) -> list[str]:
    out = []
    by_id = {s.posting.id: s for s in saved}
    submitted = {c.posting_ids[0] for c in cards if c.kind == "submit" and c.status == "done"}
    active = sorted((s for s in saved if valid_day(s.posting.deadline) and s.posting.deadline >= today()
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
        available = (_days(today(), c.due) + 1) * daily
        if total > available:
            out.append(f"{_md(c.due)}까지 할 일이 {total}시간인데, 하루 {daily}시간씩이면 {available}시간만 쓸 수 있어요. "
                       "공고를 줄이거나 하루 준비 시간을 늘려야 해요.")
            break
    return out


# ---------- 시간 가격표 (코드) ----------

def _active(saved: list[SavedPosting]) -> list[SavedPosting]:
    """아직 지원할 수 있는 공고."""
    return [s for s in saved if not s.rejected and not (s.posting.deadline and s.posting.deadline < today())]


def _prices(plan: Plan, active: list[SavedPosting]) -> list[Price]:
    """공고에 직접 연결된 카드만 센다. 보완 카드의 바탕이 된 완료 카드까지 더하면 이미 줄인 시간을 또 할인하게 된다."""
    out = []
    ordered = sorted(plan.cards, key=lambda c: (STEP[c.kind], c.title))
    for s in active:
        cards = [c for c in ordered if s.posting.id in postings_of(c)]
        items = [PriceItem(card_id=c.id, title=c.title, hours=c.hours, done=c.status == "done",
                           reduced=bool(c.reuse and c.reuse.applied)) for c in cards if c.kind != "interview"]
        full, discount = sum(i.hours for i in items), sum(i.hours for i in items if i.done)
        out.append(Price(posting_id=s.posting.id, full=full, discount=discount, current=full - discount, items=items,
                         discounted=[i.title for i in items if i.done],
                         interview_hours=sum(c.hours for c in cards if c.kind == "interview" and c.status != "done")))
    return out


def _budget(prices: list[Price], active: list[SavedPosting], daily: int) -> Budget:
    left = {i.card_id: i.hours for p in prices for i in p.items if not i.done}  # 함께 쓰는 카드는 한 번만
    needed = sum(left.values())
    until = max((s.posting.deadline for s in active if valid_day(s.posting.deadline)), default=None)
    available = (_days(today(), until) + 1) * daily if until else None
    return Budget(daily_hours=daily, until=until, available=available, needed=needed,
                  balance=available - needed if available is not None else None)


def _jobs(prices: list[Price], active: list[SavedPosting]) -> list[Job]:
    """가격표를 그대로 최적화 입력으로 쓴다. 면접 카드는 빠져 있고, 이미 지원서를 낸 공고는 더 고를 것이 없어 뺀다."""
    deadlines = {s.posting.id: valid_day(s.posting.deadline) for s in active}
    return [Job(id=p.posting_id, days=_days(today(), d) + 1 if (d := deadlines[p.posting_id]) else None,
                cards={i.card_id: i.hours for i in p.items if not i.done})
            for p in prices if not any(i.done and i.card_id == f"submit:{p.posting_id}" for i in p.items)]


def _lines(plan: Plan, cards: list[CardView], saved: list[SavedPosting]) -> list[Line]:
    """공고마다 노선 하나. 역은 끝낸 것부터, 그다음은 마감이 빠른 순서다."""
    due = {c.id: c.due or "9999" for c in cards}
    riders = {c.id: set(postings_of(c)) for c in plan.cards}
    for c in plan.cards:  # 보완 카드의 공고는 바탕이 된 완료 카드도 지나간다
        if c.reuse and c.reuse.applied and c.reuse.card_id in riders:
            riders[c.reuse.card_id] |= riders[c.id]
    ordered = sorted(plan.cards, key=lambda c: (c.status != "done", due.get(c.id, "9999"), STEP[c.kind], c.title))
    on = {s.posting.id: [c for c in ordered if s.posting.id in riders[c.id]] for s in saved}
    left = {i: sum(c.status != "done" for c in on[i]) for i in on}
    active = [s.posting.id for s in _active(saved)]

    def options(posting_id: str) -> list[TransferOption]:
        out = []
        for i in active:
            shared = [c for c in on[posting_id] if i in riders[c.id]]
            if shared:
                out.append(TransferOption(posting_id=i, remaining=left[i], reused=[c.title for c in shared if c.status == "done"]))
        return sorted(out, key=lambda o: (o.remaining, -len(o.reused)))

    out = []
    for s in sorted(saved, key=lambda s: s.saved_at):  # 담은 순서
        i = s.posting.id
        to = plan.transfers.get(i) if s.rejected else None
        out.append(Line(posting_id=i, rejected=s.rejected, remaining=left[i], transferred_to=to if to in active else None,
                        stations=[Station(card_id=c.id, title=c.title, done=c.status == "done") for c in on[i]],
                        transfers=options(i) if s.rejected else []))
    return out


def _today(cards: list[CardView], studies: dict[str, Study]) -> list[StudyToday]:
    """시작한 루틴마다 아직 안 끝낸 첫 날. 오늘 분량까지 끝낸 루틴은 뺀다."""
    out = []
    for c in cards:
        study = studies.get(c.id)
        if study is None or c.status == "done":
            continue
        n = next((i for i, d in enumerate(study.days) if not d.done), None)
        if n is None or (late := _days(study.started_on, today()) - n) < 0:
            continue
        todo = [t for t in study.days[n].plan if not t.done]
        out.append(StudyToday(card_id=c.id, card_title=c.title, number=n + 1, total=len(study.days),
                              title=study.days[n].title, tasks=study.days[n].tasks, late=late,
                              task=todo[0].text if todo else "", minutes=todo[0].minutes if todo else 0,
                              left=sum(t.minutes for t in todo)))
    return out


def build_view(plan: Plan, saved: list[SavedPosting]) -> PlanView:
    by_id = {s.posting.id: s for s in saved}
    tidied = tidy(plan, saved)
    done = {c.id for c in tidied.cards if c.status == "done"}
    for c in tidied.cards:  # 완료를 취소했거나 새 카드도 끝냈으면 더는 제안하지 않는다
        if c.reuse and not c.reuse.applied and (c.reuse.card_id not in done or c.id in done):
            c.reuse = None
        c.title = _titled(c, by_id)
    daily = plan.daily_hours
    hours = calibrate.apply(plan, tidied.cards)  # 여기부터 모든 계산은 고치고 보정한 시간을 쓴다
    views = (_view(c, by_id, daily) for c in tidied.cards)
    cards = sorted((c for c in views if c), key=lambda c: (c.due or "9999", STEP[c.kind], c.title))
    lines = _lines(tidied, cards, saved)
    arrived = {line.transferred_to for line in lines}
    for c in cards:
        c.transferred = c.status != "done" and bool(arrived & set(c.posting_ids))
    for c in cards:
        for name, value in hours[c.id].items():
            setattr(c, name, value)
    active = _active(saved)
    prices = _prices(tidied, active)
    return PlanView(cards=cards, focus=_focus(cards, by_id, daily, _picks(tidied.trials, cards, active, daily)), today=_today(cards, plan.studies),
                    warnings=_warnings(cards, [s for s in saved if not s.rejected], daily),
                    saved_hours=sum(c.saved_hours for c in cards), needs_sync=bool(new_items(plan, saved)), lines=lines,
                    prices=prices, budget=_budget(prices, active, daily),
                    optimization=optimize(_jobs(prices, active), daily),
                    calibrations=[x for kind, x in calibrate.calibrations(plan).items()
                                  if any(c.kind == kind and c.calibrated for c in cards)])
