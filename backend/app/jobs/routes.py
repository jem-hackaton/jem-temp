"""스펙, 공고 보드, 담은 공고 API.

사용자는 브라우저가 만든 UUID(X-User-Id)로 구분한다. 로그인은 없다.
"""

import asyncio
import logging
import re
import uuid
from collections.abc import Awaitable
from datetime import datetime
from typing import Annotated, TypeVar

from fastapi import APIRouter, Header, HTTPException

from app.jobs import analysis
from app.jobs.sources import KST, load_postings
from app.jobs.store import get_store
from app.schemas import (AnalyzeRequest, ImportRequest, Me, Posting, PostingList, SavedPosting,
                         SaveRequest, Spec, SpecParseRequest)

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api")
UserId = Annotated[str, Header(alias="X-User-Id", pattern=r"^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$")]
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
async def parse_spec(req: SpecParseRequest) -> Spec:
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


@router.delete("/saved/{posting_id}", status_code=204)
async def unsave(posting_id: str, user: UserId) -> None:
    await asyncio.to_thread(get_store().delete_saved, user, posting_id)
