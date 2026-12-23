"""LLM 호출마다 토큰 수를 Supabase에 남기고, 기능별 비용으로 집계한다 (ADR 0042).

보낸 글, 받은 글, 사용자 정보는 남기지 않는다. 단가가 바뀔 수 있어 금액은 저장하지 않고 볼 때 계산한다.
집계는 scripts/usage_report.py 로 본다.
"""

import logging
from concurrent.futures import ThreadPoolExecutor
from typing import Any

from pydantic import BaseModel

from app.config import get_settings
from app.db import get_db

log = logging.getLogger("uvicorn.error")

SPEECH = "speech"
AGENT = "agent"
# 응답 스키마 이름 -> 화면의 기능 이름
FEATURES = {
    "Spec": "스펙 정리", "ExtractedPosting": "공고 등록", "Found": "공고 상세 수집", "DraftAnalysis": "적합도 분석",
    "DraftPlan": "일정 합치기", "DraftMatches": "준비 재사용 제안", "DraftCerts": "자격증 추천", "DraftStudy": "공부 루틴",
    "DraftNexts": "환승 공고 찾기", "DraftText": "자소서 쓰기", "DraftEvaluation": "자소서 평가",
    "DraftQuestions": "면접 질문", "DraftFollowUp": "면접 꼬리 질문", "DraftReport": "면접 평가", SPEECH: "면접 음성",
    "DraftPool": "모의 채용: 지원자 생성", "DraftScores": "모의 채용: 심사·재심사", "DraftDebate": "모의 채용: 토론",
    "DraftAdvice": "키워드 추천", "DraftDetail": "키워드 설명", AGENT: "에이전트 대화",
}
# 100만 토큰당 달러 (입력, 캐시된 입력, 캐시 쓰기, 출력). 2026-12-24에 OpenAI 가격표에서 확인
PRICES = {"gpt-6-luna": (0.10, 0.01, 0.125, 0.50)}
SEARCH_USD = 0.01  # 웹 검색 1회


class Usage(BaseModel):
    name: str
    model: str
    input_tokens: int = 0  # 캐시된 입력과 캐시에 쓴 입력을 포함한다
    cached_tokens: int = 0
    cache_write_tokens: int = 0
    output_tokens: int = 0  # 추론 토큰을 포함한다
    reasoning_tokens: int = 0
    searches: int = 0


class Row(BaseModel):
    """기능 하나의 합계."""
    feature: str
    calls: int = 0
    input_tokens: int = 0
    cached_tokens: int = 0
    output_tokens: int = 0
    reasoning_tokens: int = 0
    usd: float = 0
    unpriced: int = 0  # 단가나 토큰 수를 몰라 금액에 넣지 못한 호출


_writer = ThreadPoolExecutor(max_workers=1, thread_name_prefix="llm-usage")


def _insert(row: dict) -> None:
    try:
        get_db().table("llm_usage").insert(row).execute()
    except Exception as e:  # 집계 때문에 AI 기능이 실패하면 안 된다
        log.warning("LLM 사용량 저장 실패 (sql/schema.sql을 실행했는지 확인): %r", e)


def _save(usage: Usage) -> None:
    """응답을 늦추지 않게 뒤에서 저장한다. Supabase 설정이 없으면 저장하지 않는다."""
    s = get_settings()
    if s.supabase_url and s.supabase_secret_key:
        _writer.submit(_insert, usage.model_dump())


def record(name: str, model: str, response: Any) -> None:
    usage = getattr(response, "usage", None)
    if usage is None:
        return
    given = getattr(usage, "input_tokens_details", None)
    made = getattr(usage, "output_tokens_details", None)
    u = Usage(name=name, model=model, input_tokens=usage.input_tokens, output_tokens=usage.output_tokens,
              cached_tokens=getattr(given, "cached_tokens", 0) or 0,
              cache_write_tokens=getattr(given, "cache_write_tokens", 0) or 0,
              reasoning_tokens=getattr(made, "reasoning_tokens", 0) or 0,
              searches=sum(o.type == "web_search_call" and o.action.type == "search" for o in getattr(response, "output", [])))
    log.info("LLM %s 입력=%s 캐시=%s 출력=%s 추론=%s", name, u.input_tokens, u.cached_tokens, u.output_tokens, u.reasoning_tokens)
    _save(u)


def record_speech(model: str) -> None:
    """음성 API는 토큰 수를 알려 주지 않아 횟수만 남긴다."""
    _save(Usage(name=SPEECH, model=model))


def cost(u: Usage) -> float | None:
    if u.model not in PRICES:
        return None
    full, cached, write, output = PRICES[u.model]
    plain = u.input_tokens - u.cached_tokens - u.cache_write_tokens
    return ((plain * full + u.cached_tokens * cached + u.cache_write_tokens * write + u.output_tokens * output) / 1_000_000
            + u.searches * SEARCH_USD)


def summarize(usages: list[Usage]) -> list[Row]:
    """기능별 합계. 비용이 큰 순서다."""
    rows: dict[str, Row] = {}
    for u in usages:
        feature = FEATURES.get(u.name, u.name)
        r = rows.setdefault(feature, Row(feature=feature))
        r.calls += 1
        r.input_tokens += u.input_tokens
        r.cached_tokens += u.cached_tokens
        r.output_tokens += u.output_tokens
        r.reasoning_tokens += u.reasoning_tokens
        usd = cost(u)
        if usd is None:
            r.unpriced += 1
        else:
            r.usd += usd
    return sorted(rows.values(), key=lambda r: (-r.usd, -r.calls))


def load(since: str, until: str) -> list[Usage]:
    """since 이상 until 미만에 남긴 기록."""
    out: list[Usage] = []
    while True:  # Supabase는 한 번에 1000개까지만 돌려준다
        rows = (get_db().table("llm_usage").select("*").gte("at", since).lt("at", until).order("id")
                .range(len(out), len(out) + 999).execute().data)
        out += [Usage.model_validate(r) for r in rows]
        if len(rows) < 1000:
            return out


def _share(part: int, whole: int) -> str:
    return f"{part / whole:.0%}" if whole else "-"


def to_markdown(rows: list[Row]) -> str:
    """발표 자료에 붙일 수 있는 표."""
    total = Row(feature="**합계**")
    for r in rows:
        for field in ("calls", "input_tokens", "cached_tokens", "output_tokens", "reasoning_tokens", "usd", "unpriced"):
            setattr(total, field, getattr(total, field) + getattr(r, field))
    lines = ["| 기능 | 호출 | 입력 토큰 | 캐시 비율 | 출력 토큰 | 추론 비율 | 비용 | 호출당 |", "|---|--:|--:|--:|--:|--:|--:|--:|"]
    for r in [*rows, total]:
        priced = r.calls - r.unpriced
        lines.append(f"| {r.feature} | {r.calls:,} | {r.input_tokens:,} | {_share(r.cached_tokens, r.input_tokens)} | {r.output_tokens:,} "
                     f"| {_share(r.reasoning_tokens, r.output_tokens)} | "
                     + (f"${r.usd:.4f} | ${r.usd / priced:.5f} |" if priced else "모름 | 모름 |"))
    if total.unpriced:
        lines.append(f"\n단가나 토큰 수를 알 수 없는 호출 {total.unpriced:,}번은 비용에서 뺐다.")
    return "\n".join(lines)
