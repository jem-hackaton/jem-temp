"""LLM 클라이언트(Claude / OpenAI) + 데모 모드(녹화/재생).

DEMO_MODE=record 로 리허설하면 fixtures/demo_cache/ 에 응답이 저장되고,
DEMO_MODE=replay 로 바꾸면 네트워크/API 없이 같은 응답이 재생된다.
"""

import asyncio
import hashlib
import json
import logging
from collections.abc import AsyncIterator, Callable
from functools import lru_cache
from typing import Any, TypeVar

import anthropic
import openai
from pydantic import BaseModel

from app.config import get_settings

log = logging.getLogger("uvicorn.error")  # 서버 로그에 보이는 로거

FALLBACK_BETA = "server-side-fallback-2026-07-01"  # 거절 시 서버가 다른 모델로 자동 재시도

T = TypeVar("T", bound=BaseModel)


@lru_cache
def get_client() -> anthropic.AsyncAnthropic:
    key = get_settings().anthropic_api_key
    # 키가 없으면 ANTHROPIC_API_KEY 환경변수나 `ant auth login` 프로필을 SDK가 알아서 찾는다
    return anthropic.AsyncAnthropic(api_key=key) if key else anthropic.AsyncAnthropic()


@lru_cache
def get_openai_client() -> openai.AsyncOpenAI:
    key = get_settings().openai_api_key
    # 키가 없으면 OPENAI_API_KEY 환경변수를 SDK가 찾는다 (없으면 생성 시 OpenAIError)
    return openai.AsyncOpenAI(api_key=key) if key else openai.AsyncOpenAI()


def cache_key(*parts: Any) -> str:
    raw = json.dumps(parts, ensure_ascii=False, sort_keys=True, default=str)
    return hashlib.sha256(raw.encode()).hexdigest()[:16]


def _cache_path(key: str):
    return get_settings().demo_cache_dir / f"{key}.json"


async def cached_events(
    key: str,
    produce: Callable[[], AsyncIterator[dict]],
    replay_delay: float = 0.03,
) -> AsyncIterator[dict]:
    """이벤트 스트림을 데모 모드에 맞게 녹화하거나 재생한다."""
    mode = get_settings().demo_mode
    path = _cache_path(key)

    if mode == "replay":
        if not path.exists():
            yield {"type": "error", "message": f"녹화본 없음 (key={key}). record 모드로 먼저 리허설하세요."}
            return
        for ev in json.loads(path.read_text(encoding="utf-8")):
            await asyncio.sleep(replay_delay if ev.get("type") == "text" else 0.4)
            yield ev
        return

    recorded: list[dict] = []
    async for ev in produce():
        recorded.append(ev)
        yield ev

    if mode == "record" and not any(e.get("type") == "error" for e in recorded):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(recorded, ensure_ascii=False, indent=1), encoding="utf-8")


def _log_usage(name: str, response: Any) -> None:
    """호출마다 토큰 수만 남긴다. 보낸 글과 받은 글은 남기지 않는다. 추론 토큰은 출력에 포함된다."""
    usage = getattr(response, "usage", None)
    if usage is None:
        return
    cached = getattr(getattr(usage, "input_tokens_details", None), "cached_tokens", 0)
    reasoning = getattr(getattr(usage, "output_tokens_details", None), "reasoning_tokens", 0)
    log.info("LLM %s 입력=%s 캐시=%s 출력=%s 추론=%s", name, usage.input_tokens, cached, usage.output_tokens, reasoning)


async def generate_structured(prompt: str, schema: type[T], system: str | None = None) -> T:
    """한 번 호출로 Pydantic 모델을 받는다 (분류/요약/추출용). 데모 모드 지원."""
    settings = get_settings()
    key = cache_key("structured", schema.__name__, system, prompt)
    path = _cache_path(key)

    if settings.demo_mode == "replay":
        return schema.model_validate_json(path.read_text(encoding="utf-8"))

    if settings.llm_provider == "openai":
        response = await get_openai_client().responses.parse(
            model=settings.openai_model,
            input=prompt,
            text_format=schema,
            store=False,
            **({"instructions": system} if system else {}),
        )
        _log_usage(schema.__name__, response)
        if response.output_parsed is None:
            raise RuntimeError(f"구조화 응답 실패 (status={response.status})")
        result = response.output_parsed
    else:
        response = await get_client().messages.parse(
            model=settings.claude_model,
            max_tokens=16000,
            output_config={"effort": settings.claude_effort},
            messages=[{"role": "user", "content": prompt}],
            output_format=schema,
            **({"system": system} if system else {}),
        )
        _log_usage(schema.__name__, response)
        if response.stop_reason == "refusal" or response.parsed_output is None:
            raise RuntimeError(f"구조화 응답 실패 (stop_reason={response.stop_reason})")
        result = response.parsed_output

    if settings.demo_mode == "record":
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(result.model_dump_json(indent=1), encoding="utf-8")
    return result


async def search_structured(prompt: str, schema: type[T], system: str, blocked_domains: list[str]) -> tuple[T, set[str]]:
    """웹 검색으로 찾은 내용을 Pydantic 모델로 받고, 검색 도구가 실제로 연 주소를 함께 돌려준다.

    LLM_PROVIDER와 상관없이 OpenAI를 쓴다. 공고 수집 스크립트 전용이라 데모 모드는 지원하지 않는다.
    """
    response = await get_openai_client().responses.parse(
        model=get_settings().openai_model, instructions=system, input=prompt, text_format=schema, store=False, timeout=120,
        tools=[{"type": "web_search", "filters": {"blocked_domains": blocked_domains},
                "user_location": {"type": "approximate", "country": "KR"}}])
    if response.output_parsed is None:
        raise RuntimeError(f"웹 검색 응답 실패 (status={response.status})")
    _log_usage(schema.__name__, response)
    actions = [o.action for o in response.output if o.type == "web_search_call"]
    return response.output_parsed, {a.url for a in actions if a.type in ("open_page", "find_in_page") and a.url}


async def generate_speech(text: str, voice: str, style: str) -> bytes:
    """글을 사람 목소리(mp3)로 바꾼다. LLM_PROVIDER와 상관없이 OpenAI를 쓴다. 데모 모드 지원."""
    settings = get_settings()
    path = _cache_path(cache_key("speech", settings.openai_tts_model, voice, style, text)).with_suffix(".mp3")

    if settings.demo_mode == "replay":
        return path.read_bytes()

    response = await get_openai_client().audio.speech.create(
        model=settings.openai_tts_model, voice=voice, input=text, instructions=style, response_format="mp3", timeout=20)
    if settings.demo_mode == "record":
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(response.content)
    return response.content
