from collections.abc import AsyncIterable

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.sse import EventSourceResponse

from app.agent import loop
from app.config import get_settings
from app.jobs.routes import router as jobs_router
from app.schemas import AgentRunRequest, ApprovalDecision, ResetRequest

settings = get_settings()
app = FastAPI(title="개취뽀 API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=settings.cors_origin_regex or None,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(jobs_router)


@app.get("/health")
async def health() -> dict:
    return {"ok": True, "demo_mode": settings.demo_mode, "model": settings.claude_model}


@app.post("/api/agent/run", response_class=EventSourceResponse)
async def agent_run(req: AgentRunRequest) -> AsyncIterable[dict]:
    async for ev in loop.start(req.message, req.session_id):
        yield ev


@app.post("/api/agent/approve", response_class=EventSourceResponse)
async def agent_approve(req: ApprovalDecision) -> AsyncIterable[dict]:
    async for ev in loop.resume(req.session_id, req.approved, req.feedback):
        yield ev


@app.post("/api/reset")
async def reset(req: ResetRequest) -> dict:
    loop.reset(req.session_id)
    return {"ok": True}
