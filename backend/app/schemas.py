"""프론트와 공유하는 API 계약. 바꾸면 frontend/src/lib/types.ts도 같이 바꿀 것."""

from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field


class AgentRunRequest(BaseModel):
    message: str = Field(min_length=1)
    session_id: str | None = None  # 이전 응답의 session 이벤트 값. 있으면 같은 대화를 이어간다


class ResetRequest(BaseModel):
    session_id: str | None = None  # 이 세션만 지운다 (다른 사용자 세션은 건드리지 않음)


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


class TextResetEvent(BaseModel):
    """직전에 보낸 텍스트 중 마지막 chars 글자(UTF-16 길이)를 지우라는 신호. 같은 턴을 재시도할 때 보낸다."""
    type: Literal["text_reset"] = "text_reset"
    chars: int


class NoticeEvent(BaseModel):
    """에러는 아니지만 사용자에게 알릴 것 (예: 이전 대화가 만료돼 새로 시작함)."""
    type: Literal["notice"] = "notice"
    message: str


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
    SessionEvent | StepEvent | TextEvent | TextResetEvent | NoticeEvent
    | ApprovalRequestEvent | DoneEvent | ErrorEvent,
    Field(discriminator="type"),
]
