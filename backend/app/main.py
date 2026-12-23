import logging
from collections.abc import AsyncIterable

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.sse import EventSourceResponse
from postgrest import APIError

from app.agent import loop
from app.auth import UserId
from app.config import get_settings
from app.jobs.committee_routes import router as committee_router
from app.jobs.crew_routes import router as crew_router
from app.jobs.routes import router as jobs_router
from app.poppy import router as poppy_router
from app.schemas import AgentRunRequest, ApprovalDecision, ResetRequest

log = logging.getLogger(__name__)
settings = get_settings()
app = FastAPI(title="취뽀챌린저 API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=settings.cors_origin_regex or None,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(jobs_router)
app.include_router(committee_router)
app.include_router(crew_router)
app.include_router(poppy_router)


@app.exception_handler(APIError)
async def database_error(_: Request, exc: APIError) -> JSONResponse:
    log.error("DB 오류: %s", exc)
    missing_table = exc.code == "PGRST205"
    return JSONResponse(status_code=503, content={"detail": (
        "데이터베이스에 필요한 테이블이 없어요. backend/sql/schema.sql을 다시 실행해 주세요." if missing_table
        else "데이터베이스에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.")})


@app.get("/health")
async def health() -> dict:
    return {"ok": True, "demo_mode": settings.demo_mode, "model": settings.claude_model}


@app.post("/api/agent/run", response_class=EventSourceResponse)
async def agent_run(req: AgentRunRequest, _: UserId) -> AsyncIterable[dict]:
    async for ev in loop.start(req.message, req.session_id):
        yield ev


@app.post("/api/agent/approve", response_class=EventSourceResponse)
async def agent_approve(req: ApprovalDecision, _: UserId) -> AsyncIterable[dict]:
    async for ev in loop.resume(req.session_id, req.approved, req.feedback):
        yield ev


@app.post("/api/reset")
async def reset(req: ResetRequest, _: UserId) -> dict:
    loop.reset(req.session_id)
    return {"ok": True}
