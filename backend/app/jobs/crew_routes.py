"""크루 API. 같은 크루의 사람만 서로가 공개한 내용을 본다."""

import asyncio
import secrets
import time
import uuid
from collections import defaultdict

from fastapi import APIRouter, HTTPException

from app.auth import UserId
from app.jobs import crew
from app.jobs.sources import now
from app.jobs.store import get_store
from app.schemas import (CheerRequest, Crew, CrewCreate, CrewInvite, CrewJoin, CrewMemberDetail, CrewShare, CrewView,
                         Membership)

router = APIRouter(prefix="/api/crew")
# 정원을 넘기거나 같은 사람의 변경이 사라지지 않게 순서대로 처리한다 (서버 한 대 전제)
_door = asyncio.Lock()
_locks: dict[str, asyncio.Lock] = defaultdict(asyncio.Lock)
# 짧은 코드를 하나씩 넣어 보며 남의 크루를 찾지 못하게, 틀린 횟수를 사람마다 센다
_wrong: dict[str, list[float]] = defaultdict(list)


async def _db(work, *args):
    return await asyncio.to_thread(work, *args)


async def _me(user: str) -> Membership:
    member = await _db(get_store().get_member, user)
    if member is None:
        raise HTTPException(404, "들어가 있는 크루가 없어요.")
    return member


async def _view(user: str) -> CrewView:
    store = get_store()
    me = await _me(user)
    found, members = await asyncio.gather(_db(store.get_crew, me.crew_id), _db(store.list_members, me.crew_id))

    async def load(m: Membership):
        return m, *await asyncio.gather(_db(store.get_plan, m.user_id), _db(store.list_saved, m.user_id))
    return crew.build(found, me, await asyncio.gather(*(load(m) for m in members)))


async def _new_code() -> str:
    while True:
        code = "".join(secrets.choice(crew.CODE_LETTERS) for _ in range(crew.CODE_LENGTH))
        if await _db(get_store().find_crew, code) is None:
            return code


async def _find(user: str, code: str) -> tuple[Crew, list[Membership]]:
    _wrong[user] = [t for t in _wrong[user] if time.monotonic() - t < crew.WRONG_CODE_SECONDS]
    if len(_wrong[user]) >= crew.WRONG_CODES:
        raise HTTPException(429, "초대 코드를 여러 번 틀렸어요. 10분 뒤에 다시 시도해 주세요.")
    # 아직 6자리로 바꾸지 않은 예전 코드는 대소문자를 구분한다
    found = await _db(get_store().find_crew, code.upper() if len(code) == crew.CODE_LENGTH else code)
    if found is None:
        _wrong[user].append(time.monotonic())
        raise HTTPException(404, "초대 코드가 맞지 않거나 없어진 크루예요.")
    return found, await _db(get_store().list_members, found.id)


async def _enter(user: str, crew_id: str, name: str) -> None:
    await _db(get_store().put_member, Membership(user_id=user, crew_id=crew_id, id=uuid.uuid4().hex[:12], name=name, joined_at=now()))


async def _check_free(user: str) -> None:
    if await _db(get_store().get_member, user):
        raise HTTPException(409, "이미 들어가 있는 크루가 있어요. 그 크루에서 나간 뒤 다시 시도해 주세요.")


@router.get("")
async def get_crew(user: UserId) -> CrewView | None:
    store = get_store()
    me = await _db(store.get_member, user)
    if me is None:
        return None
    view = await _view(user)
    if len(view.code) == crew.CODE_LENGTH:
        return view
    async with _door:  # 예전의 긴 코드는 6자리로 바꾼다. 전에 보낸 링크는 쓸 수 없게 된다 (ADR 0040)
        old = await _db(store.get_crew, me.crew_id)
        if old and len(old.code) != crew.CODE_LENGTH:
            await _db(store.put_crew, old.model_copy(update={"code": await _new_code()}))
    return await _view(user)


@router.post("")
async def create_crew(req: CrewCreate, user: UserId) -> CrewView:
    async with _door:
        await _check_free(user)
        made = Crew(id=str(uuid.uuid4()), code=await _new_code(), name=req.name)
        await _db(get_store().put_crew, made)
        await _enter(user, made.id, req.member_name)
    return await _view(user)


@router.get("/invite/{code}")
async def get_invite(code: str, user: UserId) -> CrewInvite:
    found, members = await _find(user, code)
    return CrewInvite(name=found.name, members=[m.name for m in members], full=len(members) >= crew.MAX_MEMBERS)


@router.post("/join")
async def join_crew(req: CrewJoin, user: UserId) -> CrewView:
    async with _door:
        await _check_free(user)
        found, members = await _find(user, req.code)
        if len(members) >= crew.MAX_MEMBERS:
            raise HTTPException(409, f"크루가 꽉 찼어요. 한 크루에는 {crew.MAX_MEMBERS}명까지 들어갈 수 있어요.")
        if any(m.name == req.member_name for m in members):
            raise HTTPException(409, "크루에 같은 이름이 있어요. 다른 이름을 적어 주세요.")
        await _enter(user, found.id, req.member_name)
    return await _view(user)


@router.delete("/me", status_code=204)
async def leave_crew(user: UserId) -> None:
    store = get_store()
    async with _door, _locks[user]:
        me = await _me(user)
        await _db(store.delete_member, user)
        if not await _db(store.list_members, me.crew_id):
            await _db(store.delete_crew, me.crew_id)


@router.put("/me/share")
async def put_share(req: CrewShare, user: UserId) -> CrewView:
    store = get_store()
    async with _locks[user]:
        me = await _me(user)
        saved = await _db(store.list_saved, user)
        me.share = req.model_copy(update={"essays": []})
        me.essays_at = {s.posting.id: s.saved_at for s in saved if s.posting.id in req.essays}
        await _db(store.put_member, me)
    return await _view(user)


@router.post("/cheer")
async def cheer(req: CheerRequest, user: UserId) -> CrewView:
    async with _locks[user]:
        me = await _me(user)
        news = next((n for n in (await _view(user)).news if n.id == req.news_id), None)
        if news is None or news.me:
            raise HTTPException(409, "지금은 응원할 수 없는 소식이에요. 화면을 새로 고쳐 주세요.")
        me.cheers = [c for c in me.cheers if c != req.news_id] + ([req.news_id] if req.on else [])
        await _db(get_store().put_member, me)
    return await _view(user)


@router.get("/members/{member_id}")
async def get_member(member_id: str, user: UserId) -> CrewMemberDetail:
    store = get_store()
    me = await _me(user)
    member = next((m for m in await _db(store.list_members, me.crew_id) if m.id == member_id), None)
    if member is None:
        raise HTTPException(404, "크루에 없는 사람이에요.")
    saved, spec, docs = await asyncio.gather(
        _db(store.list_saved, member.user_id), _db(store.get_spec, member.user_id), _db(store.list_documents, member.user_id))
    return crew.detail(member, saved, spec, docs)
