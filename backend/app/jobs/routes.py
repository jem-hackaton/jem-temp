"""스펙, 공고 보드, 담은 공고 API.

공고 목록만 공개하고, 나머지는 로그인한 사용자(UserId)만 쓴다.
"""

import asyncio
import logging
import re
import uuid
from collections import defaultdict
from collections.abc import Awaitable
from datetime import datetime
from typing import TypeVar

from fastapi import APIRouter, HTTPException

from app.auth import UserId
from app.jobs import analysis, interview, plan, recycle, reuse, study, writing
from app.jobs.sources import KST, load_postings
from app.jobs.store import get_store
from app.schemas import (AnalyzeRequest, Card, CardUpdate, DocumentsView, ImportRequest, InterviewRequest,
                         InterviewView, Me, NextPosting, Plan, PlanUpdate, PlanView, Posting, PostingList, QuizRequest,
                         Recycle, ReuseDecision, SavedPosting, SavedUpdate, SaveRequest, Spec, SpecParseRequest, StudyView,
                         TransferRequest, Version, Writing, WritingRequest)

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api")
T = TypeVar("T")


async def _ai(work: Awaitable[T]) -> T:
    try:
        return await work
    except Exception as e:
        log.exception("LLM 작업 실패")
        raise HTTPException(502, "AI 분석에 실패했어요. 잠시 후 다시 시도해 주세요.") from e


def _now() -> str:
    return datetime.now(KST).isoformat()


async def _get_saved(user: str, posting_id: str) -> SavedPosting:
    saved = await asyncio.to_thread(get_store().get_saved, user, posting_id)
    if saved is None:
        raise HTTPException(404, "담은 공고를 찾을 수 없어요.")
    return saved


@router.get("/postings")
async def postings() -> PostingList:
    return await load_postings()


@router.get("/me")
async def me(user: UserId) -> Me:
    store = get_store()
    spec, saved = await asyncio.gather(asyncio.to_thread(store.get_spec, user), asyncio.to_thread(store.list_saved, user))
    return Me(spec=spec, saved=saved, storage=store.kind)


@router.post("/spec/parse")
async def parse_spec(req: SpecParseRequest, _: UserId) -> Spec:
    return await _ai(analysis.parse_spec(req.text))


@router.put("/spec")
async def put_spec(spec: Spec, user: UserId) -> Me:
    store = get_store()
    changed = await asyncio.to_thread(store.get_spec, user) != spec
    await asyncio.to_thread(store.put_spec, user, spec)
    if changed:
        for s in await asyncio.to_thread(store.list_saved, user):
            if s.analysis and not s.analysis.stale:
                s.analysis.stale = True
                await asyncio.to_thread(store.put_saved, user, s)
    return await me(user)


@router.post("/saved")
async def save(req: SaveRequest, user: UserId) -> SavedPosting:
    store = get_store()
    existing = await asyncio.to_thread(store.get_saved, user, req.posting_id)
    if existing:
        return existing
    posting = next((p for p in (await load_postings()).postings if p.id == req.posting_id), None)
    if posting is None:
        raise HTTPException(404, "마감됐거나 내려간 공고예요.")
    saved = SavedPosting(posting=posting, saved_at=_now())
    await asyncio.to_thread(store.put_saved, user, saved)
    return saved


@router.post("/saved/import")
async def import_posting(req: ImportRequest, user: UserId) -> SavedPosting:
    """붙여 넣은 공고문을 내 공고로 등록한다."""
    found = await _ai(analysis.extract_posting(req.text))
    deadline = found.deadline if re.fullmatch(r"\d{4}-\d{2}-\d{2}", found.deadline or "") else None
    posting = Posting(id=f"custom-{uuid.uuid4().hex[:12]}", type=found.type, org=found.org, title=found.title,
                      deadline=deadline, tags=found.tags[:8], url=req.url, apply_url=req.url,
                      source="직접 등록", details={}, custom=True)
    saved = SavedPosting(posting=posting, saved_at=_now(), source_text=req.text)
    await asyncio.to_thread(get_store().put_saved, user, saved)
    return saved


@router.post("/saved/{posting_id}/analyze")
async def analyze(posting_id: str, req: AnalyzeRequest, user: UserId) -> SavedPosting:
    store = get_store()
    saved = await _get_saved(user, posting_id)
    spec = await asyncio.to_thread(store.get_spec, user)
    if spec is None:
        raise HTTPException(409, "먼저 내 스펙을 등록해 주세요.")
    if req.text:
        saved.source_text = req.text
    saved.analysis = await _ai(analysis.analyze(saved, spec))
    await _get_saved(user, posting_id)  # 분석하는 동안 공고를 뺐으면 되살리지 않는다
    saved.analysis.stale = await asyncio.to_thread(store.get_spec, user) != spec
    await asyncio.to_thread(store.put_saved, user, saved)
    return saved


@router.patch("/saved/{posting_id}")
async def update_saved(posting_id: str, req: SavedUpdate, user: UserId) -> SavedPosting:
    saved = await _get_saved(user, posting_id)
    stages = req.stages or saved.stages
    if req.rejected is False:
        stages = [s.model_copy(update={"result": None}) if s.result == "rejected" else s for s in stages]
    elif req.rejected and not saved.rejected:
        now = next((s for s in stages if s.result is None), stages[-1])
        stages = [s.model_copy(update={"result": "rejected"}) if s is now else s for s in stages]
    saved.set_stages(stages)
    await asyncio.to_thread(get_store().put_saved, user, saved)
    return saved


@router.delete("/saved/{posting_id}", status_code=204)
async def unsave(posting_id: str, user: UserId) -> None:
    await asyncio.to_thread(get_store().delete_saved, user, posting_id)


# ---------- 준비 일정 (칸반) ----------

# 같은 사용자의 계획을 동시에 고치면 한쪽이 사라지므로 순서대로 처리한다 (서버 한 대 전제)
_sync_locks: dict[str, asyncio.Lock] = defaultdict(asyncio.Lock)
_write_locks: dict[str, asyncio.Lock] = defaultdict(asyncio.Lock)


async def _load_plan(user: str):
    store = get_store()
    return await asyncio.gather(asyncio.to_thread(store.get_plan, user), asyncio.to_thread(store.list_saved, user))


@router.get("/plan")
async def get_plan(user: UserId) -> PlanView:
    return plan.build_view(*await _load_plan(user))


@router.patch("/plan")
async def update_plan(req: PlanUpdate, user: UserId) -> PlanView:
    """하루에 준비할 수 있는 시간을 바꾸고 잔액, 시작일, 주의를 다시 계산한다."""
    async with _write_locks[user]:
        current, saved = await _load_plan(user)
        current.daily_hours = req.daily_hours
        await asyncio.to_thread(get_store().put_plan, user, current)
    return plan.build_view(current, saved)


@router.post("/plan/sync")
async def sync_plan(user: UserId) -> PlanView:
    """아직 카드가 없는 요건과 문항을 카드로 만들거나 기존 카드에 합친다."""
    async with _sync_locks[user]:
        before, saved = await _load_plan(user)
        before = plan.tidy(before, saved)  # 공통 카드에도 새 문항을 넣을 수 있게 먼저 채운다
        items = plan.new_items(before, saved)
        draft = await _ai(plan.draft_tasks(before, items, saved)) if items else None
        known, found = {c.id for c in before.cards}, {}
        if draft:
            preview = before.model_copy(deep=True)
            plan.apply_tasks(preview, items, draft, before)
            found = await _ai(reuse.find_reuse([c for c in preview.cards if c.id not in known], before, saved))
        async with _write_locks[user]:
            current, saved = await _load_plan(user)  # LLM을 기다리는 동안 옮긴 카드와 뺀 공고를 반영한다
            if draft:
                current = plan.tidy(current, saved)
                plan.apply_tasks(current, items, draft, before)
                for c in current.cards:
                    if c.id not in known and c.sources:
                        c.reuse = found.get((c.sources[0].posting_id, c.sources[0].text))
            current = plan.tidy(current, saved)
            await asyncio.to_thread(get_store().put_plan, user, current)
        return plan.build_view(current, saved)


@router.patch("/plan/cards/{card_id}")
async def move_card(card_id: str, req: CardUpdate, user: UserId) -> PlanView:
    async with _write_locks[user]:
        current, saved = await _load_plan(user)
        card = next((c for c in current.cards if c.id == card_id), None)
        if card is None:  # 화면에는 보이지만 아직 저장되지 않은 공고별 기본 카드
            card = next((c for c in plan.tidy(current, saved).cards if c.id == card_id), None)
            if card is None:
                raise HTTPException(404, "카드를 찾을 수 없어요. 일정을 새로 고쳐 주세요.")
            current.cards.append(card)
        card.status = req.status
        await asyncio.to_thread(get_store().put_plan, user, current)
    return plan.build_view(current, saved)


@router.post("/plan/cards/{card_id}/reuse")
async def decide_reuse(card_id: str, req: ReuseDecision, user: UserId) -> PlanView:
    """완료한 카드를 다시 쓰자는 제안을 적용하거나, 거절하고 새로 준비한다."""
    async with _write_locks[user]:
        current, saved = await _load_plan(user)
        offered = {c.id for c in plan.build_view(current, saved).cards if c.reuse and not c.reuse.applied}
        card = next((c for c in current.cards if c.id == card_id), None)
        if card is None or card_id not in offered:
            raise HTTPException(409, "이미 처리했거나 더는 적용할 수 없는 제안이에요. 일정을 새로 고쳐 주세요.")
        if req.apply:
            reuse.apply_reuse(current, card)
        else:
            card.reuse = None
        await asyncio.to_thread(get_store().put_plan, user, current)
    return plan.build_view(current, saved)


@router.post("/plan/transfer")
async def transfer(req: TransferRequest, user: UserId) -> PlanView:
    """불합격한 공고에서 갈아탄다. 갈아탈 공고의 카드 중 일정에 없는 것만 채우고, 끝낸 카드는 다시 넣지 않는다."""
    await sync_plan(user)
    async with _write_locks[user]:
        current, saved = await _load_plan(user)
        line = next((x for x in plan.build_view(current, saved).lines if x.posting_id == req.from_id), None)
        if line is None or req.to_id not in {o.posting_id for o in line.transfers}:
            raise HTTPException(409, "지금은 이 공고로 환승할 수 없어요. 노선도를 새로 고쳐 주세요.")
        current.transfers[req.from_id] = req.to_id
        await asyncio.to_thread(get_store().put_plan, user, current)
    return plan.build_view(current, saved)


# ---------- 공부 루틴 ----------

def _study_card(current: Plan, saved: list[SavedPosting], card_id: str) -> Card:
    """공부할 수 있는 카드. 아직 저장되지 않은 코딩테스트 카드면 계획에 넣는다."""
    card = next((c for c in current.cards if c.id == card_id), None)
    if card is None:
        card = next((c for c in plan.tidy(current, saved).cards if c.id == card_id), None)
        if card:
            current.cards.append(card)
    if card is None or card.kind not in study.STUDY_KINDS:
        raise HTTPException(404, "공부할 카드를 찾을 수 없어요.")
    return card


def _study_view(current: Plan, saved: list[SavedPosting], card_id: str) -> StudyView:
    card = next((c for c in plan.build_view(current, saved).cards if c.id == card_id), None)
    if card is None:
        raise HTTPException(404, "공부할 카드를 찾을 수 없어요.")
    return StudyView(card=card, study=current.studies.get(card_id))


@router.get("/plan/cards/{card_id}/study")
async def get_study(card_id: str, user: UserId) -> StudyView:
    current, saved = await _load_plan(user)
    _study_card(current, saved, card_id)
    return _study_view(current, saved, card_id)


@router.post("/plan/cards/{card_id}/study")
async def start_study(card_id: str, user: UserId) -> StudyView:
    """공부를 날짜별로 나눈다. 이미 있으면 그대로 돌려준다."""
    current, saved = await _load_plan(user)
    card = _study_card(current, saved, card_id)
    if card_id not in current.studies:
        spec = await asyncio.to_thread(get_store().get_spec, user)
        created = await _ai(study.create(card, spec))
        async with _write_locks[user]:
            current, saved = await _load_plan(user)
            card = _study_card(current, saved, card_id)
            current.studies.setdefault(card_id, created)
            if card.status == "todo":
                card.status = "doing"
            await asyncio.to_thread(get_store().put_plan, user, current)
    return _study_view(current, saved, card_id)


def _study_day(current: Plan, card_id: str, number: int):
    found = current.studies.get(card_id)
    if found is None or not 0 <= number < len(found.days):
        raise HTTPException(404, "공부 일정을 찾을 수 없어요. 새로 고쳐 주세요.")
    return found.days[number]


@router.post("/plan/cards/{card_id}/study/{number}")
async def open_lesson(card_id: str, number: int, user: UserId) -> StudyView:
    """그날의 학습지를 만든다. 이미 있으면 그대로 돌려준다."""
    current, saved = await _load_plan(user)
    card = _study_card(current, saved, card_id)
    if _study_day(current, card_id, number).lesson is None:
        lesson = await _ai(study.write_lesson(card, current.studies[card_id], number))
        async with _write_locks[user]:
            current, saved = await _load_plan(user)
            _study_card(current, saved, card_id)
            day = _study_day(current, card_id, number)
            day.lesson = day.lesson or lesson
            await asyncio.to_thread(get_store().put_plan, user, current)
    return _study_view(current, saved, card_id)


@router.post("/plan/cards/{card_id}/study/{number}/quiz")
async def submit_quiz(card_id: str, number: int, req: QuizRequest, user: UserId) -> StudyView:
    async with _write_locks[user]:
        current, saved = await _load_plan(user)
        card = _study_card(current, saved, card_id)
        day = _study_day(current, card_id, number)
        if day.lesson is None or len(req.answers) != len(day.lesson.quiz):
            raise HTTPException(422, "모든 문제에 답해 주세요.")
        study.grade(current, card, number, req.answers)
        await asyncio.to_thread(get_store().put_plan, user, current)
    return _study_view(current, saved, card_id)


# ---------- 이력서·자소서 ----------

async def _require_spec(user: str) -> Spec:
    spec = await asyncio.to_thread(get_store().get_spec, user)
    if spec is None:
        raise HTTPException(409, "먼저 내 스펙을 등록해 주세요.")
    return spec


@router.get("/saved/{posting_id}/documents")
async def get_documents(posting_id: str, user: UserId) -> DocumentsView:
    saved = await _get_saved(user, posting_id)
    docs = await asyncio.to_thread(get_store().get_documents, user, posting_id)
    questions, basis = writing.questions_of(saved)
    return DocumentsView(resume=docs.resume, essays=docs.essays, interview=interview.view(docs.interview), questions=questions, questions_basis=basis)


async def _reusable(user: str, posting_id: str, question: str) -> tuple[Writing, str] | None:
    """비슷한 문항에 이미 쓴 글과 그 공고 이름."""
    store = get_store()
    for other, text in writing.similar_questions(await asyncio.to_thread(store.get_plan, user), posting_id, question):
        saved = await asyncio.to_thread(store.get_saved, user, other)
        answer = (await asyncio.to_thread(store.get_documents, user, other)).essays.get(text)
        if saved and answer:
            return answer, saved.posting.org or saved.posting.title
    return None


@router.post("/saved/{posting_id}/documents")
async def write_document(posting_id: str, req: WritingRequest, user: UserId) -> Writing:
    store = get_store()
    saved = await _get_saved(user, posting_id)
    if req.question is not None and req.question not in {q.text for q in writing.questions_of(saved)[0]}:
        raise HTTPException(404, "이 공고에 없는 문항이에요.")
    docs = await asyncio.to_thread(store.get_documents, user, posting_id)
    old = docs.resume if req.question is None else docs.essays.get(req.question)

    if req.action == "draft":
        spec = await _require_spec(user)
        reuse = await _reusable(user, posting_id, req.question) if req.question else None
        # 이미 쓴 답의 메모도 넘겨야 그 답에 나온 경험을 사실로 쓸 수 있다
        note = "\n".join(dict.fromkeys(filter(None, [reuse[0].note, req.note]))) if reuse else req.note
        new = await _ai(writing.write(saved, spec, req.question, note, reuse=reuse[0].text if reuse else None))
        result = Writing(**new.model_dump(), note=note, adapted_from=reuse[1] if reuse else None)
    elif req.action == "restore":
        if old is None or old.previous is None:
            raise HTTPException(409, "되돌릴 글이 없어요.")
        result = old.model_copy(update={**dict(old.previous), "previous": None})
    else:
        if not req.text.strip():
            raise HTTPException(422, "글을 먼저 써 주세요.")
        same = old is not None and old.text == req.text
        base = old if same else Writing(text=req.text, note=req.note, evidence=old.evidence if old else [],
                                        adapted_from=old.adapted_from if old else None)
        if req.action == "evaluate":
            result = base.model_copy(update={"evaluation": await _ai(writing.evaluate(saved, req.question, req.text))})
        else:
            spec = await _require_spec(user)
            if base.evaluation is None:
                base.evaluation = await _ai(writing.evaluate(saved, req.question, req.text))
            new = await _ai(writing.write(saved, spec, req.question, req.note, current=base))
            new.evaluation = await _ai(writing.evaluate(saved, req.question, new.text))
            result = Writing(**new.model_dump(), note=req.note, adapted_from=base.adapted_from,
                             previous=Version(text=base.text, evidence=base.evidence, evaluation=base.evaluation))

    async with _write_locks[user]:
        await _get_saved(user, posting_id)  # 쓰는 동안 공고를 뺐으면 되살리지 않는다
        docs = await asyncio.to_thread(store.get_documents, user, posting_id)  # 그사이 쓴 다른 문항을 지킨다
        if req.question is None:
            docs.resume = result
        else:
            docs.essays[req.question] = result
        await asyncio.to_thread(store.put_documents, user, posting_id, docs)
    return result


# ---------- AI 면접 ----------

@router.post("/saved/{posting_id}/interview")
async def run_interview(posting_id: str, req: InterviewRequest, user: UserId) -> InterviewView:
    store = get_store()
    saved = await _get_saved(user, posting_id)
    spec = await _require_spec(user)
    docs = await asyncio.to_thread(store.get_documents, user, posting_id)
    now = docs.interview
    before = now.model_copy(deep=True) if now else None
    if req.action == "start":
        now = await _ai(interview.start(saved, spec, docs))
    else:
        if now is None or now.report:
            raise HTTPException(409, "진행 중인 면접이 없어요. 새로 시작해 주세요.")
        if req.action == "answer":
            if not req.answer.strip():
                raise HTTPException(422, "답변을 입력해 주세요.")
            if now.turns[-1].answer is None:  # 피드백만 실패했으면 답은 이미 저장돼 있다
                await _ai(interview.answer(saved, now, req.answer.strip()))
        elif not any(t.answer for t in now.turns):
            raise HTTPException(409, "답변을 하나 이상 한 뒤에 끝낼 수 있어요.")

    async def store_interview(expected) -> None:
        async with _write_locks[user]:
            await _get_saved(user, posting_id)
            latest = await asyncio.to_thread(store.get_documents, user, posting_id)  # 그사이 쓴 글을 지킨다
            if latest.interview != expected:
                raise HTTPException(409, "다른 창에서 면접이 진행됐어요. 새로 고쳐 주세요.")
            latest.interview = now
            await asyncio.to_thread(store.put_documents, user, posting_id, latest)

    await store_interview(before)
    if req.action == "finish" or now.turns[-1].answer is not None:
        before = now.model_copy(deep=True)
        await _ai(interview.finish(saved, spec, docs, now))
        await store_interview(before)
    return interview.view(now)


# ---------- 불합격한 준비 되살리기 ----------

@router.get("/saved/{posting_id}/recycle")
async def get_recycle(posting_id: str, user: UserId) -> Recycle:
    await _get_saved(user, posting_id)
    return recycle.recycle(*await _load_plan(user), posting_id)


@router.post("/saved/{posting_id}/recycle")
async def find_next(posting_id: str, user: UserId) -> list[NextPosting]:
    """끝낸 준비를 다시 쓸 수 있는 공고를 찾는다."""
    rejected = await _get_saved(user, posting_id)
    current, saved = await _load_plan(user)
    spec = await asyncio.to_thread(get_store().get_spec, user)
    board = await load_postings()
    return await _ai(recycle.next_postings(current, saved, rejected, spec, board.postings))
