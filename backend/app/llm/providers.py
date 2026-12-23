"""LLM 제공사 어댑터 (LLM_PROVIDER=openai | anthropic).

loop.py는 제공사와 상관없이 아래 3가지만 쓴다.
- user(text) / results([...]) : 대화 기록에 덧붙일 항목 (기록은 우리 서버 세션에 보관)
- stream(system, history)    : 텍스트 조각(str)을 흘려보내고 마지막에 Turn 하나를 낸다
"""

import json
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass, field
from typing import Any, Literal

import openai

from app.agent.tools import TOOLS, tool_definitions
from app.config import get_settings
from app.llm import usage
from app.llm.client import FALLBACK_BETA


@dataclass
class ToolCall:
    id: str
    name: str
    input: Any  # JSON을 못 읽었으면 None -> 루프의 Pydantic 검증에서 INVALID_INPUT 처리


@dataclass
class ToolResult:
    call_id: str
    content: str
    is_error: bool = False


@dataclass
class Turn:
    stop: Literal["end", "refusal", "pause", "max_tokens"]
    calls: list[ToolCall] = field(default_factory=list)
    items: list[Any] = field(default_factory=list)  # 기록에 덧붙일 모델 응답


class AnthropicProvider:
    def __init__(self, get_client: Callable[[], Any]):
        self._get_client = get_client

    def user(self, text: str) -> list[dict]:
        return [{"role": "user", "content": text}]

    def results(self, results: list[ToolResult]) -> list[dict]:
        return [{"role": "user", "content": [
            {"type": "tool_result", "tool_use_id": r.call_id, "content": r.content,
             **({"is_error": True} if r.is_error else {})}
            for r in results
        ]}]

    async def stream(self, system: str, history: list) -> AsyncIterator[str | Turn]:
        settings = get_settings()
        async with self._get_client().beta.messages.stream(
            model=settings.claude_model,
            max_tokens=64000,
            system=system,
            tools=tool_definitions(),
            messages=history,
            output_config={"effort": settings.claude_effort},
            betas=[FALLBACK_BETA],
            fallbacks="default",
        ) as stream:
            async for event in stream:
                if event.type == "text":
                    yield event.text
            response = await stream.get_final_message()
        usage.record(usage.AGENT, settings.claude_model, response)

        stop = {"refusal": "refusal", "pause_turn": "pause", "max_tokens": "max_tokens"}.get(
            response.stop_reason, "end")
        calls = [ToolCall(b.id, b.name, b.input) for b in response.content if b.type == "tool_use"]
        yield Turn(stop, calls, [{"role": "assistant", "content": response.content}])


def openai_tool_definitions() -> list[dict]:
    defs = []
    for t in TOOLS.values():
        fn = openai.pydantic_function_tool(t.input_model, name=t.name, description=t.description)["function"]
        defs.append({"type": "function", **fn})  # Responses API 형식 (strict 스키마)
    return defs


class OpenAIProvider:
    """Responses API. previous_response_id 없이 기록 전체를 매번 보낸다 (store=False)."""

    def __init__(self, get_client: Callable[[], Any]):
        self._get_client = get_client

    def user(self, text: str) -> list[dict]:
        return [{"role": "user", "content": text}]

    def results(self, results: list[ToolResult]) -> list[dict]:
        return [{"type": "function_call_output", "call_id": r.call_id, "output": r.content} for r in results]

    async def stream(self, system: str, history: list) -> AsyncIterator[str | Turn]:
        settings = get_settings()
        # responses.stream() 도우미는 응답 항목에 SDK 전용 필드(parsed_arguments)를 붙여
        # 그대로 다시 보내면 400이 난다 -> 원시 스트림을 쓴다
        stream = await self._get_client().responses.create(
            model=settings.openai_model,
            instructions=system,
            input=history,
            tools=openai_tool_definitions(),
            store=False,
            include=["reasoning.encrypted_content"],  # store=False 에서 추론 항목을 다음 요청에 다시 보내려면 필요
            stream=True,
        )
        response = None
        async for event in stream:
            if event.type == "response.output_text.delta":
                yield event.delta
            elif event.type in ("response.completed", "response.incomplete", "response.failed"):
                response = event.response
            elif event.type == "error":
                raise RuntimeError(f"OpenAI 스트림 오류: {event.message}")

        if response is None:
            raise RuntimeError("OpenAI 응답이 끝나지 않고 끊겼습니다.")
        usage.record(usage.AGENT, settings.openai_model, response)
        if response.status == "failed":
            raise RuntimeError(response.error.message if response.error else "응답 생성 실패")
        reason = response.incomplete_details.reason if response.incomplete_details else None
        refused = reason == "content_filter" or any(
            c.type == "refusal" for o in response.output if o.type == "message" for c in o.content)

        calls = []
        for o in response.output:
            if o.type == "function_call":
                try:
                    args = json.loads(o.arguments)
                except json.JSONDecodeError:
                    args = None
                calls.append(ToolCall(o.call_id, o.name, args))
        stop = "refusal" if refused else "max_tokens" if reason == "max_output_tokens" else "end"
        yield Turn(stop, calls, [o.to_dict(mode="json") for o in response.output])
