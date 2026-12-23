"""모의 채용위원회 API. 오래 걸려서 단계를 나누고, 화면이 단계마다 진행 상황을 보여 준다. 면접은 선택이고, AI 면접 기록을 가져와 쓴다."""

import asyncio

from fastapi import APIRouter, HTTPException

from app.auth import UserId
from app.jobs import committee, plan
from app.jobs.committee import Applicant, ComboRequest, Effect, Final, FinalRequest, JudgeRequest, RankingRequest, Verdict, WhatIfRequest
from app.jobs.routes import _ai, _get_saved, _load_plan, _require_spec, _write_locks, sync_plan
from app.jobs.store import get_store
from app.jobs.writing import questions_of
from app.schemas import Documents, SavedPosting

MAX_BODY = 250_000  # 화면이 보낸 지원서가 이보다 길면 심사하지 않는다 (글자 수)

router = APIRouter(prefix="/api/saved/{posting_id}/committee")


async def _analyzed(user: str, posting_id: str) -> SavedPosting:
    saved = await _get_saved(user, posting_id)
    if saved.analysis is None:
        raise HTTPException(409, "먼저 담은 공고에서 내 스펙과 비교해 주세요.")
    return saved


async def _written(user: str, posting_id: str) -> Documents:
    """모든 문항에 답을 쓴 자소서. 하나라도 비었으면 심사하지 않는다."""
    docs = await asyncio.to_thread(get_store().get_documents, user, posting_id)
    if not questions_of(docs):
        raise HTTPException(409, "이 공고의 자소서 문항을 추가하고 먼저 써 주세요.")
    if committee.missing_essays(docs):
        raise HTTPException(409, "아직 쓰지 않은 자소서 문항이 있어요. 모두 쓴 뒤에 심사받을 수 있어요.")
    return docs


def _check_ranking(req: RankingRequest) -> None:
    # 면접 점수는 모두 있거나 모두 없어야 한다
    interviewed = {None not in (r.interview, r.total, r.final_rank) for r in req.ranking}
    if (sum(r.me for r in req.ranking) != 1 or len(interviewed) != 1
            or any(set(r.scores) != set(committee.JUDGES) for r in req.ranking)):
        raise HTTPException(422, "심사 결과가 올바르지 않아요. 처음부터 다시 심사해 주세요.")


def _check_size(req: JudgeRequest | RankingRequest) -> None:
    if len(req.model_dump_json()) > MAX_BODY:
        raise HTTPException(422, "지원서가 너무 길어요. 처음부터 다시 심사해 주세요.")


@router.post("/pool")
async def make_pool(posting_id: str, user: UserId) -> list[Applicant]:
    """공고와 자소서 문항에 맞춰 가상 지원자를 만든다."""
    saved = await _analyzed(user, posting_id)
    await _require_spec(user)
    docs = await _written(user, posting_id)
    return await _ai(committee.make_pool(saved, [q.text for q in questions_of(docs)]))


@router.post("/judge")
async def judge(posting_id: str, req: JudgeRequest, user: UserId) -> Verdict:
    """내 지원서를 섞어 심사하고 토론해 서류 순위를 매긴다."""
    _check_size(req)
    saved = await _analyzed(user, posting_id)
    spec = await _require_spec(user)
    docs = await _written(user, posting_id)
    questions = [q.text for q in questions_of(docs)]
    if any(len(a.essays) != len(questions) for a in req.applicants):
        raise HTTPException(409, "심사하는 동안 자소서 문항이 바뀌었어요. 처음부터 다시 심사해 주세요.")
    return await _ai(committee.judge(saved, questions, committee.my_application(spec, docs), req.applicants))


@router.post("/final")
async def final(posting_id: str, req: FinalRequest, user: UserId) -> Final:
    """고른 AI 면접 기록의 점수를 더해 최종 순위를 매긴다. 이미 시험한 준비의 최종 순위도 함께 계산한다."""
    _check_size(req)
    _check_ranking(req)
    await _get_saved(user, posting_id)
    records = (await asyncio.to_thread(get_store().get_documents, user, posting_id)).interviews
    interview = next((i for i in records if i.id == req.interview_id), None)
    if interview is None:
        raise HTTPException(409, "가져온 면접 기록을 찾지 못했어요. 기록을 다시 골라 주세요.")
    ranking = committee.finalize(req.ranking, interview.report.score)
    return Final(ranking=ranking, effects=[committee.with_final(e, ranking) for e in req.effects])


@router.post("/what-if")
async def what_if(posting_id: str, req: WhatIfRequest, user: UserId) -> list[Effect]:
    """남은 준비(또는 직접 적은 조건)를 하나씩 끝냈다고 보고 다시 심사한다. 시간 대비 효과가 큰 순서다."""
    _check_size(req)
    _check_ranking(req)
    questions = [q.text for q in questions_of(await _written(user, posting_id))]
    saved = await _analyzed(user, posting_id)
    if not req.custom:
        await sync_plan(user)  # 일정 화면을 아직 열지 않았어도 요건별 준비 카드가 있어야 한다
    left = committee.scenarios_of(plan.build_view(*await _load_plan(user)).cards, posting_id)
    if req.custom:
        return await _ai(committee.what_if(saved, questions, req.ranking, [req.custom], beside=left))
    return await _ai(committee.what_if(saved, questions, req.ranking, left)) if left else []


@router.post("/combo")
async def combo(posting_id: str, req: ComboRequest, user: UserId) -> list[Effect]:
    """마감까지 할 수 있는 준비 조합을 골라 준비 하나씩과 나란히 다시 심사하고, 결과를 일정의 '먼저 할 일'에 쓰게 저장한다."""
    _check_size(req)
    _check_ranking(req)
    questions = [q.text for q in questions_of(await _written(user, posting_id))]
    saved = await _analyzed(user, posting_id)
    if not any(e.card_id for e in req.effects):
        return []
    daily = (await _load_plan(user))[0].daily_hours
    effects, trials = await _ai(committee.find_combo(saved, questions, req.ranking, req.effects, plan.hours_until(saved, daily)))
    async with _write_locks[user]:  # 심사하는 동안 바뀐 일정에 결과만 더한다
        current, _ = await _load_plan(user)
        current.trials[posting_id] = trials
        await asyncio.to_thread(get_store().put_plan, user, current)
    return effects
