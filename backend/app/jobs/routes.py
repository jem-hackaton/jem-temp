"""스펙, 공고 보드, 담은 공고 API.

공고 목록만 공개하고, 나머지는 로그인한 사용자(UserId)만 쓴다.
"""

import asyncio
import logging
import uuid
from collections import defaultdict
from collections.abc import Awaitable, Callable
from typing import TypeVar

from fastapi import APIRouter, HTTPException, Query, Response, UploadFile

from app.auth import UserId
from app.jobs import analysis, certs, insights, interview, keywords, optimize, plan, portfolio, recycle, reuse, study, writing
from app.jobs.collected import merge
from app.jobs.sources import collected, load_postings, now as _now, valid_day
from app.jobs.store import get_store
from app.schemas import (AnalyzeRequest, ApplyRecord, Card, CardUpdate, CertRequest, CertSuggestion, Documents, DocumentsView,
                         EssayQuestion, EssayQuestionInput, ExamId, ImportRequest, Insights, InterviewRequest,
                         InterviewView, Keyword, KeywordAdvice, Me, NextPosting, OptimizationExample, Plan, PlanUpdate, PlanView, Portfolio, Posting, PostingList,
                         Recycle, ReuseDecision, TaskCheck, TimeRecord, SavedPosting, SavedUpdate, SaveRequest, Spec, SpecParseRequest, StudyView,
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


async def _store_spec(user: str, old: Spec | None, spec: Spec) -> Me:
    store = get_store()
    await asyncio.to_thread(store.put_spec, user, spec)
    # LLM에 보내지 않는 개인정보만 바뀌었으면 분석 결과는 그대로다
    if old is None or analysis.spec_items(old) != analysis.spec_items(spec):
        for s in await asyncio.to_thread(store.list_saved, user):
            if s.analysis and not s.analysis.stale:
                s.analysis.stale = True
                await asyncio.to_thread(store.put_saved, user, s)
    return await me(user)


@router.put("/spec")
async def put_spec(spec: Spec, user: UserId) -> Me:
    old = await asyncio.to_thread(get_store().get_spec, user)
    spec.portfolio = old.portfolio if old else None  # 파일은 아래 API로만 바꾼다
    return await _store_spec(user, old, spec)


async def _files(work: Callable[..., T], *args) -> T:
    try:
        return await asyncio.to_thread(work, *args)
    except Exception as e:
        log.exception("파일 저장소 오류. Supabase에 portfolios 버킷이 있는지 확인 (sql/schema.sql)")
        raise HTTPException(503, "포트폴리오 파일을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.") from e


@router.put("/spec/portfolio")
async def put_portfolio(file: UploadFile, user: UserId) -> Me:
    data = await file.read(portfolio.MAX_BYTES + 1)
    if len(data) > portfolio.MAX_BYTES:
        raise HTTPException(413, "10MB까지 올릴 수 있어요.")
    if b"%PDF-" not in data[:1024]:
        raise HTTPException(415, "PDF 파일만 올릴 수 있어요.")
    text = await asyncio.to_thread(portfolio.extract_text, data)
    store = get_store()
    await _files(store.put_portfolio, user, data)
    old = await asyncio.to_thread(store.get_spec, user)
    spec = (old or Spec.model_validate({})).model_copy(update={"portfolio": Portfolio(
        filename=(file.filename or "portfolio.pdf")[:200], size=len(data), uploaded_at=_now(), text=text)})
    return await _store_spec(user, old, spec)


@router.get("/spec/portfolio")
async def get_portfolio(user: UserId) -> Response:
    store = get_store()
    spec = await asyncio.to_thread(store.get_spec, user)
    data = await _files(store.get_portfolio, user) if spec and spec.portfolio else None
    if data is None:
        raise HTTPException(404, "올린 포트폴리오가 없어요.")
    return Response(data, media_type="application/pdf", headers={"Cache-Control": "private, no-store"})


@router.delete("/spec/portfolio")
async def delete_portfolio(user: UserId) -> Me:
    store = get_store()
    old = await asyncio.to_thread(store.get_spec, user)
    if old is None or old.portfolio is None:
        return await me(user)
    await _files(store.delete_portfolio, user)
    return await _store_spec(user, old, old.model_copy(update={"portfolio": None}))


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
    posting = Posting(id=f"custom-{uuid.uuid4().hex[:12]}", type=found.type, org=found.org, title=found.title,
                      deadline=valid_day(found.deadline), tags=found.tags[:8], url=req.url, apply_url=req.url,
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
    saved.posting = merge(saved.posting, (await collected()).get(posting_id))  # 담은 뒤에 찾은 상세 내용도 쓴다
    saved.analysis = await _ai(analysis.analyze(saved, spec))
    await _get_saved(user, posting_id)  # 분석하는 동안 공고를 뺐으면 되살리지 않는다
    now = await asyncio.to_thread(store.get_spec, user)
    saved.analysis.stale = now is None or analysis.spec_items(now) != analysis.spec_items(spec)
    await asyncio.to_thread(store.put_saved, user, saved)
    return saved


@router.patch("/saved/{posting_id}")
async def update_saved(posting_id: str, req: SavedUpdate, user: UserId) -> SavedPosting:
    saved = await _get_saved(user, posting_id)
    if req.stages:
        saved.set_stages(req.stages)
        if saved.rejected:
            saved.record = saved.record or ApplyRecord()
    if req.rejected is not None:
        saved.set_rejected(req.rejected)
    saved.sync_record()
    await asyncio.to_thread(get_store().put_saved, user, saved)
    return saved


@router.put("/saved/{posting_id}/record")
async def put_record(posting_id: str, record: ApplyRecord, user: UserId) -> SavedPosting:
    """실제 지원 결과, 받은 면접 질문, 제출한 자소서를 남긴다."""
    saved = await _get_saved(user, posting_id)
    record.interview_questions = [q.strip() for q in record.interview_questions if q.strip()]
    saved.set_record(record)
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


@router.get("/plan/optimize/example")
async def optimize_example(_: UserId, daily_hours: int = Query(2, ge=1, le=8)) -> OptimizationExample:
    """마감순과 골라서 준비하는 것의 차이를 보여 주는 예시 데이터. 내 일정과는 상관없다."""
    return optimize.example(daily_hours)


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
            found = await _ai(reuse.find_reuse([c for c in preview.cards if c.id not in known and plan.postings_of(c)], before, saved))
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
        if req.status:
            if req.status == "done" and card.status != "done":
                current.done_at[card_id] = _now()
            card.status = req.status
            if req.status != "done":  # 끝낸 것을 취소하면 그 기록도 뺀다
                current.records.pop(card_id, None)
        if "hours" in req.model_fields_set:
            if req.hours is None:
                current.overrides.pop(card_id, None)
            else:
                current.overrides[card_id] = req.hours
        if req.actual_hours is not None:
            if card.status != "done":
                raise HTTPException(409, "끝낸 일에만 걸린 시간을 적을 수 있어요.")
            current.records[card_id] = TimeRecord(kind=card.kind, estimate=card.hours, actual=req.actual_hours)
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
            raise HTTPException(409, "지금은 이 공고로 환승할 수 없어요. 화면을 새로 고쳐 주세요.")
        current.transfers[req.from_id] = req.to_id
        await asyncio.to_thread(get_store().put_plan, user, current)
    return plan.build_view(current, saved)


@router.get("/insights")
async def get_insights(user: UserId) -> Insights:
    """공고, 스펙, 자소서, 지원 결과를 이어서 찾은 것. LLM 없이 계산한다."""
    store = get_store()
    (current, saved), spec, docs = await asyncio.gather(
        _load_plan(user), asyncio.to_thread(store.get_spec, user), asyncio.to_thread(store.list_documents, user))
    return insights.find(current, saved, spec, docs)


# ---------- 자격증 추천 ----------

@router.post("/plan/certs")
async def suggest_certs(user: UserId) -> list[CertSuggestion]:
    """담은 공고의 직무에 도움이 될 자격증을 추천한다. 저장하지 않는다."""
    current, saved = await _load_plan(user)
    spec = await asyncio.to_thread(get_store().get_spec, user)
    return await _ai(certs.suggest(plan.tidy(current, saved), saved, spec))


@router.post("/plan/certs/{exam_id}")
async def add_cert(exam_id: ExamId, req: CertRequest, user: UserId) -> PlanView:
    async with _write_locks[user]:
        current, saved = await _load_plan(user)
        mine = {s.posting.id for s in certs.active(saved)}
        ids = [i for i in dict.fromkeys(req.posting_ids) if i in mine]
        if not ids:
            raise HTTPException(404, "담은 공고를 찾을 수 없어요. 다시 추천받아 주세요.")
        current = plan.tidy(current, saved)
        certs.add(current, exam_id, ids)
        await asyncio.to_thread(get_store().put_plan, user, current)
    return plan.build_view(current, saved)


# ---------- 면접·코딩테스트 키워드 ----------

@router.get("/plan/keywords")
async def get_keywords(user: UserId) -> KeywordAdvice | None:
    """마지막으로 추천받은 키워드. 아직 없으면 null이다."""
    current, _ = await _load_plan(user)
    return current.keywords


@router.post("/plan/keywords")
async def suggest_keywords(user: UserId) -> KeywordAdvice:
    """담은 공고 전체를 보고 새로 추천해 저장한다."""
    store = get_store()
    current, saved = await _load_plan(user)
    if not certs.active(saved):
        raise HTTPException(409, "모집 중인 공고를 담으면 추천해 드려요.")
    spec, docs = await asyncio.gather(asyncio.to_thread(store.get_spec, user), asyncio.to_thread(store.list_documents, user))
    advice = await _ai(keywords.suggest(saved, spec, docs, current.keywords))
    async with _write_locks[user]:
        current, _ = await _load_plan(user)
        current.keywords = advice
        await asyncio.to_thread(store.put_plan, user, current)
    return advice


@router.post("/plan/keywords/{keyword_id}")
async def open_keyword(keyword_id: str, user: UserId) -> Keyword:
    """설명과 예상 질문을 처음 열 때 만들어 저장한다. 이미 있으면 그대로 돌려준다."""
    store = get_store()

    def find(current: Plan) -> Keyword:
        found = next((k for k in current.keywords.interview if k.id == keyword_id), None) if current.keywords else None
        if found is None:
            raise HTTPException(404, "키워드를 찾을 수 없어요. 새로 고쳐 주세요.")
        return found

    current, saved = await _load_plan(user)
    keyword = find(current)
    if keyword.detail is None:
        detail = await _ai(keywords.explain(keyword, saved, await asyncio.to_thread(store.get_spec, user)))
        async with _write_locks[user]:
            current, _ = await _load_plan(user)
            keyword = find(current)
            if keyword.detail is None:
                keyword.detail = detail
                await asyncio.to_thread(store.put_plan, user, current)
    return keyword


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
        hours = _study_view(current, saved, card_id).card.hours  # 직접 고치고 보정한 시간 (ADR 0027)
        created = await _ai(study.create(card.model_copy(update={"hours": hours}), spec, current.daily_hours))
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


@router.patch("/plan/cards/{card_id}/study/{number}")
async def finish_day(card_id: str, number: int, req: TaskCheck, user: UserId) -> StudyView:
    """할 일 목록이 없는 예전 루틴의 하루를 끝내거나 되돌린다."""
    async with _write_locks[user]:
        current, saved = await _load_plan(user)
        card = _study_card(current, saved, card_id)
        if _study_day(current, card_id, number).plan:
            raise HTTPException(409, "할 일을 체크해서 끝내 주세요.")
        study.finish(current, card, number, req.done)
        await asyncio.to_thread(get_store().put_plan, user, current)
    return _study_view(current, saved, card_id)


@router.patch("/plan/cards/{card_id}/study/{number}/tasks/{index}")
async def check_task(card_id: str, number: int, index: int, req: TaskCheck, user: UserId) -> StudyView:
    async with _write_locks[user]:
        current, saved = await _load_plan(user)
        card = _study_card(current, saved, card_id)
        if not 0 <= index < len(_study_day(current, card_id, number).plan):
            raise HTTPException(404, "할 일을 찾을 수 없어요. 새로 고쳐 주세요.")
        study.check(current, card, number, index, req.done)
        await asyncio.to_thread(get_store().put_plan, user, current)
    return _study_view(current, saved, card_id)


# ---------- 자소서 ----------

async def _require_spec(user: str) -> Spec:
    spec = await asyncio.to_thread(get_store().get_spec, user)
    if spec is None:
        raise HTTPException(409, "먼저 내 스펙을 등록해 주세요.")
    return spec


def _documents_view(docs: Documents) -> DocumentsView:
    return DocumentsView(essays=docs.essays, interview=interview.view(docs.interview),
                         interviews=[interview.view(i) for i in reversed(docs.interviews)],
                         questions=writing.questions_of(docs))


@router.get("/saved/{posting_id}/documents")
async def get_documents(posting_id: str, user: UserId) -> DocumentsView:
    await _get_saved(user, posting_id)
    return _documents_view(await asyncio.to_thread(get_store().get_documents, user, posting_id))


async def _change_question(user: str, posting_id: str, question_id: str | None,
                           new: EssayQuestionInput | None) -> DocumentsView:
    """question_id가 없으면 추가, new가 없으면 삭제, 둘 다 있으면 수정. 답은 고친 문항으로 옮긴다."""
    store = get_store()
    async with _write_locks[user]:
        await _get_saved(user, posting_id)
        docs = await asyncio.to_thread(store.get_documents, user, posting_id)
        docs.questions = writing.questions_of(docs)
        old = next((q for q in docs.questions if q.id == question_id), None)
        if question_id and old is None:
            raise HTTPException(404, "이 공고에 없는 문항이에요.")
        if new and any(q.text == new.text for q in docs.questions if q is not old):
            raise HTTPException(409, "이미 있는 문항이에요.")
        answer = docs.essays.pop(old.text, None) if old else None
        if new is None:
            docs.questions.remove(old)
        else:
            question = EssayQuestion(id=question_id or uuid.uuid4().hex[:12], **new.model_dump())
            if old:
                docs.questions[docs.questions.index(old)] = question
            else:
                docs.questions.append(question)
            if answer:
                docs.essays[question.text] = answer
        await asyncio.to_thread(store.put_documents, user, posting_id, docs)
    return _documents_view(docs)


@router.post("/saved/{posting_id}/questions")
async def add_question(posting_id: str, req: EssayQuestionInput, user: UserId) -> DocumentsView:
    return await _change_question(user, posting_id, None, req)


@router.put("/saved/{posting_id}/questions/{question_id}")
async def edit_question(posting_id: str, question_id: str, req: EssayQuestionInput, user: UserId) -> DocumentsView:
    return await _change_question(user, posting_id, question_id, req)


@router.delete("/saved/{posting_id}/questions/{question_id}")
async def delete_question(posting_id: str, question_id: str, user: UserId) -> DocumentsView:
    return await _change_question(user, posting_id, question_id, None)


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
    docs = await asyncio.to_thread(store.get_documents, user, posting_id)
    limits = {q.text: q.limit for q in writing.questions_of(docs)}
    if req.question not in limits:
        raise HTTPException(404, "이 공고에 없는 문항이에요.")
    limit = limits[req.question]
    old = docs.essays.get(req.question)

    if req.action == "draft":
        spec = await _require_spec(user)
        reuse = await _reusable(user, posting_id, req.question)
        # 이미 쓴 답의 메모도 넘겨야 그 답에 나온 경험을 사실로 쓸 수 있다
        note = "\n".join(dict.fromkeys(filter(None, [reuse[0].note, req.note]))) if reuse else req.note
        new = await _ai(writing.write(saved, spec, req.question, note, limit, reuse=reuse[0].text if reuse else None))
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
            new = await _ai(writing.write(saved, spec, req.question, req.note, limit, current=base))
            new.evaluation = await _ai(writing.evaluate(saved, req.question, new.text))
            result = Writing(**new.model_dump(), note=req.note, adapted_from=base.adapted_from,
                             previous=Version(text=base.text, evidence=base.evidence, evaluation=base.evaluation))

    async with _write_locks[user]:
        await _get_saved(user, posting_id)  # 쓰는 동안 공고를 뺐으면 되살리지 않는다
        docs = await asyncio.to_thread(store.get_documents, user, posting_id)  # 그사이 쓴 다른 문항을 지킨다
        if req.question not in {q.text for q in writing.questions_of(docs)}:
            raise HTTPException(409, "쓰는 동안 문항이 바뀌었어요. 다시 시도해 주세요.")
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
        history = await asyncio.to_thread(store.list_saved, user)
        asked = [q for s in history if s.record for q in s.record.interview_questions][:30]
        now = await _ai(interview.start(saved, spec, docs, asked))
    else:
        if now is None:
            raise HTTPException(409, "진행 중인 면접이 없어요. 새로 시작해 주세요.")
        if req.action == "answer":
            if not req.answer.strip():
                raise HTTPException(422, "답변을 입력해 주세요.")
            if now.turns[-1].answer is None:  # 피드백만 실패했으면 답은 이미 저장돼 있다
                await _ai(interview.answer(saved, now, req.answer.strip(), req.signals))
        elif not any(t.answer for t in now.turns):
            raise HTTPException(409, "답변을 하나 이상 한 뒤에 끝낼 수 있어요.")

    async def store_interview(expected) -> None:
        async with _write_locks[user]:
            await _get_saved(user, posting_id)
            latest = await asyncio.to_thread(store.get_documents, user, posting_id)  # 그사이 쓴 글을 지킨다
            if latest.interview != expected:
                raise HTTPException(409, "다른 창에서 면접이 진행됐어요. 새로 고쳐 주세요.")
            if now.report:  # 끝난 면접은 기록으로 쌓아, 새 면접을 봐도 남긴다
                latest.interview = None
                latest.interviews.append(now)
            else:
                latest.interview = now
            await asyncio.to_thread(store.put_documents, user, posting_id, latest)

    await store_interview(before)
    if req.action == "finish" or now.turns[-1].answer is not None:
        before = now.model_copy(deep=True)
        await _ai(interview.finish(saved, spec, docs, now))
        now.at = _now()
        await store_interview(before)
    return interview.view(now)


@router.post("/saved/{posting_id}/interview/voice", response_class=Response)
async def interview_voice(posting_id: str, user: UserId) -> Response:
    """지금 답할 질문을 읽은 소리(mp3). 읽을 글은 저장된 면접에서만 가져온다."""
    await _get_saved(user, posting_id)
    now = (await asyncio.to_thread(get_store().get_documents, user, posting_id)).interview
    if now is None or now.turns[-1].answer is not None:
        raise HTTPException(409, "지금 읽을 질문이 없어요.")
    return Response(await _ai(interview.ask_aloud(now)), media_type="audio/mpeg", headers={"Cache-Control": "no-store"})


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
    return await _ai(recycle.next_postings(current, saved, rejected, spec, [p for p in board.postings if not p.closed]))
