"""수동 에이전트 루프 (사람 승인 단계 포함). LLM 제공사는 app/llm/providers.py 에서 고른다.

흐름: run(message) -> [LLM <-> 도구]* -> 승인 필요 도구면 approval_request 후 멈춤
      -> approve(decision) -> 이어서 진행 -> done
      -> run(message, session_id) 로 같은 대화를 이어간다
세션은 메모리에만 저장된다 (서버 재시작/Render sleep 시 사라짐 - 데모용으로 충분).
"""

import json
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from typing import Any

import anthropic
import openai
from pydantic import ValidationError

from app.agent.tools import TOOLS
from app.config import get_settings
from app.llm.client import cache_key, cached_events, get_client, get_openai_client
from app.llm.providers import AnthropicProvider, OpenAIProvider, ToolCall, ToolResult, Turn
from app.schemas import (ApprovalRequestEvent, DoneEvent, ErrorEvent, NoticeEvent,
                         SessionEvent, StepEvent, TextEvent, TextResetEvent)

SYSTEM_PROMPT = """너는 세종대학교 학생을 돕는 AI 에이전트다.
필요하면 도구로 학생 정보와 자료를 확인한 뒤 답한다. 추측하지 말고 자료에 근거해 답하고,
제출처럼 되돌리기 어려운 작업은 해당 도구를 호출해 사용자 승인을 받는다.
답변은 한국어로, 짧고 구체적으로 쓴다."""
# TODO: 주제가 정해지면 위 프롬프트를 교체

MAX_TURNS = 12


@dataclass
class Session:
    id: str
    trail: list[str]  # 데모 캐시 키 (사용자 입력/결정 순서)
    messages: list[Any] = field(default_factory=list)  # 제공사 형식의 대화 기록
    ready_results: list[ToolResult] = field(default_factory=list)
    pending: list[ToolCall] = field(default_factory=list)  # 승인 대기 도구 호출
    awaiting_results: bool = False  # 도구 호출 뒤 결과를 아직 못 붙임 (에러로 중단되면 True로 남음)


SESSIONS: dict[str, Session] = {}


def _provider() -> AnthropicProvider | OpenAIProvider:
    if get_settings().llm_provider == "openai":
        return OpenAIProvider(get_openai_client)
    return AnthropicProvider(get_client)


def _ev(model) -> dict:
    return model.model_dump()


def _rebind(ev: dict, session_id: str) -> dict:
    # 재생 시 녹화 당시 session_id를 현재 세션으로 바꿔 끼운다
    return {**ev, "session_id": session_id} if "session_id" in ev else ev


def _utf16_len(text: str) -> int:
    # 프론트(JS) 문자열 길이와 맞추기 위해 UTF-16 코드 유닛 수로 센다
    return len(text.encode("utf-16-le")) // 2


async def start(message: str, session_id: str | None = None) -> AsyncIterator[dict]:
    s = SESSIONS.get(session_id) if session_id else None
    if s is not None and s.pending:
        yield _ev(ErrorEvent(message="승인 대기 중인 작업이 있습니다. 먼저 승인하거나 거절하세요."))
        return

    notice = None
    if session_id and s is None:
        notice = "이전 대화가 만료돼 새 대화로 시작했어요."
    elif s is not None and s.awaiting_results:
        notice = "이전 대화를 이어갈 수 없어 새 대화로 시작했어요."
        SESSIONS.pop(s.id, None)
        s = None

    if s is None:
        s = Session(id=uuid.uuid4().hex, trail=[message])
        SESSIONS[s.id] = s
    else:
        s.trail.append(message)
    s.messages += _provider().user(message)

    if notice:
        yield _ev(NoticeEvent(message=notice))
    async for ev in cached_events(cache_key(s.trail), lambda: _run(s)):
        yield _rebind(ev, s.id)


def reset(session_id: str | None) -> None:
    if session_id:
        SESSIONS.pop(session_id, None)


async def resume(session_id: str, approved: bool, feedback: str | None) -> AsyncIterator[dict]:
    s = SESSIONS.get(session_id)
    if s is None:
        yield _ev(ErrorEvent(message="세션이 만료됐습니다. 처음부터 다시 시작하세요."))
        return
    s.trail.append(f"approved={approved}|{feedback or ''}")
    async for ev in cached_events(cache_key(s.trail), lambda: _decide(s, approved, feedback)):
        yield _rebind(ev, s.id)


async def _decide(s: Session, approved: bool, feedback: str | None) -> AsyncIterator[dict]:
    yield _ev(SessionEvent(session_id=s.id))
    if not s.pending:
        yield _ev(ErrorEvent(message="승인 대기 중인 작업이 없습니다."))
        return
    block = s.pending.pop(0)
    tool = TOOLS[block.name]
    if approved:
        async for ev in _execute(s, block):
            yield ev
    else:
        s.ready_results.append(ToolResult(block.id, f"사용자가 거절함. 사유: {feedback or '없음'}", True))
        yield _ev(StepEvent(step_id=block.id, label=tool.label, status="error", detail="사용자 거절"))
    async for ev in _continue(s):
        yield ev


async def _execute(s: Session, block: ToolCall) -> AsyncIterator[dict]:
    tool = TOOLS[block.name]
    yield _ev(StepEvent(step_id=block.id, label=tool.label, status="running"))
    try:
        result = await tool.run(tool.input_model.model_validate(block.input))
        s.ready_results.append(ToolResult(block.id, result))
        yield _ev(StepEvent(step_id=block.id, label=tool.label, status="done", detail=result[:120]))
    except Exception as e:  # 도구 실패는 모델에게 알려서 스스로 수습하게 한다
        s.ready_results.append(ToolResult(block.id, f"오류: {e}", True))
        yield _ev(StepEvent(step_id=block.id, label=tool.label, status="error", detail=str(e)))


async def _continue(s: Session) -> AsyncIterator[dict]:
    """대기 중인 승인이 남았으면 다음 승인 요청, 아니면 도구 결과를 붙여 루프 재개."""
    if s.pending:
        nxt = s.pending[0]
        tool = TOOLS[nxt.name]
        inp = tool.input_model.model_validate(nxt.input)
        yield _ev(ApprovalRequestEvent(session_id=s.id, tool=nxt.name,
                                       title=tool.approval_title(inp) if tool.approval_title else tool.label,
                                       payload=inp.model_dump()))
        return
    _flush_results(s)
    async for ev in _loop(s):
        yield ev


def _flush_results(s: Session) -> None:
    s.messages += _provider().results(s.ready_results)
    s.ready_results = []
    s.awaiting_results = False


async def _run(s: Session) -> AsyncIterator[dict]:
    yield _ev(SessionEvent(session_id=s.id))
    async for ev in _loop(s):
        yield ev


async def _loop(s: Session) -> AsyncIterator[dict]:
    settings = get_settings()
    key_name = "OPENAI_API_KEY" if settings.llm_provider == "openai" else "ANTHROPIC_API_KEY"
    json_retries = 0
    try:
        provider = _provider()
        for _ in range(MAX_TURNS):
            step_id = f"think-{len(s.messages)}"
            yield _ev(StepEvent(step_id=step_id, label="생각 중", status="running"))
            streamed = 0  # 이번 시도에서 화면에 보낸 글자 수 (재시도 시 지우기용)
            try:
                async for chunk in provider.stream(SYSTEM_PROMPT, s.messages):
                    if isinstance(chunk, Turn):
                        response = chunk
                    else:
                        streamed += _utf16_len(chunk)
                        yield _ev(TextEvent(delta=chunk))
                json_retries = 0
            except ValueError:  # Claude SDK가 도구 입력 JSON을 전혀 파싱 못한 경우: 같은 턴 재시도
                json_retries += 1
                if json_retries > 2:
                    raise
                if streamed:
                    yield _ev(TextResetEvent(chars=streamed))  # 같은 턴을 다시 받으므로 앞 텍스트 제거
                continue
            yield _ev(StepEvent(step_id=step_id, label="생각 중", status="done"))

            if response.stop == "refusal":
                yield _ev(ErrorEvent(message="모델이 이 요청을 거절했습니다. 질문을 바꿔 보세요."))
                return
            s.messages += response.items
            if response.stop == "pause":
                continue
            if not response.calls:
                yield _ev(DoneEvent())
                return
            s.awaiting_results = True
            if response.stop == "max_tokens":
                yield _ev(ErrorEvent(message="응답이 너무 길어 중단됐습니다."))
                return

            for block in response.calls:
                tool = TOOLS.get(block.name)
                if tool is None:
                    s.ready_results.append(ToolResult(block.id, f"알 수 없는 도구: {block.name}", True))
                    continue
                try:
                    tool.input_model.model_validate(block.input)
                except ValidationError as e:
                    s.ready_results.append(ToolResult(block.id, json.dumps(
                        {"INVALID_INPUT": e.errors(include_url=False)}, ensure_ascii=False, default=str), True))
                    continue
                if tool.requires_approval:
                    s.pending.append(block)
                else:
                    async for ev in _execute(s, block):
                        yield ev

            if s.pending:
                async for ev in _continue(s):  # 승인 요청을 보내고 멈춤
                    yield ev
                return
            _flush_results(s)

        yield _ev(ErrorEvent(message="작업 단계가 너무 많아 중단했습니다."))
    except (anthropic.AuthenticationError, openai.AuthenticationError):
        yield _ev(ErrorEvent(message=f"API 인증 실패: {key_name}를 확인하세요."))
    except (anthropic.RateLimitError, openai.RateLimitError):
        yield _ev(ErrorEvent(message="요청 한도 초과. 잠시 후 다시 시도하세요."))
    except (anthropic.APIStatusError, openai.APIStatusError) as e:
        yield _ev(ErrorEvent(message=f"API 오류 ({e.status_code}): {e.message}"))
    except (anthropic.APIConnectionError, openai.APIConnectionError):
        yield _ev(ErrorEvent(message="네트워크 오류. DEMO_MODE=replay 로 전환을 고려하세요."))
    except Exception as e:  # 인증 미설정(TypeError/OpenAIError) 등: 스트림이 끊기지 않게 에러 이벤트로 알린다
        yield _ev(ErrorEvent(message=f"서버 오류: {e}"))
