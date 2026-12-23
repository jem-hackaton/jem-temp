"""프론트와 공유하는 API 계약. 바꾸면 frontend/src/lib/types.ts도 같이 바꿀 것."""

from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field


class AgentRunRequest(BaseModel):
    message: str = Field(min_length=1)


class ApprovalDecision(BaseModel):
    session_id: str
    approved: bool
    feedback: str | None = None  # 거절/수정 사유를 에이전트에게 전달


# ---- SSE 이벤트 (type 필드로 구분) ----

class SessionEvent(BaseModel):
    type: Literal["session"] = "session"
    session_id: str


class StepEvent(BaseModel):
    type: Literal["step"] = "step"
    step_id: str
    label: str  # 타임라인에 보일 문구 ("자료 검색 중")
    status: Literal["running", "done", "error"]
    detail: str | None = None


class TextEvent(BaseModel):
    type: Literal["text"] = "text"
    delta: str


class ApprovalRequestEvent(BaseModel):
    type: Literal["approval_request"] = "approval_request"
    session_id: str
    tool: str
    title: str
    payload: dict[str, Any]


class DoneEvent(BaseModel):
    type: Literal["done"] = "done"


class ErrorEvent(BaseModel):
    type: Literal["error"] = "error"
    message: str


AgentEvent = Annotated[
    SessionEvent | StepEvent | TextEvent | ApprovalRequestEvent | DoneEvent | ErrorEvent,
    Field(discriminator="type"),
]
