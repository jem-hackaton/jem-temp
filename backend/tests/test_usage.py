"""LLM 사용량 기록과 기능별 집계 (ADR 0037)."""

import asyncio
from types import SimpleNamespace as NS

import pytest

import app.llm.client as llm
from app.config import get_settings
from app.jobs.analysis import ExtractedPosting
from app.llm import usage
from app.llm.usage import Usage
from conftest import o_response, o_text, set_demo_mode, sse

SAVE = usage._save  # conftest가 바꾸기 전의 실제 함수
POSTING = ExtractedPosting(type="job", org=None, title="백엔드", deadline=None, tags=[])


def tokens(given=100, cached=10, made=50, reasoning=30, write=0):
    return NS(input_tokens=given, output_tokens=made, output_tokens_details=NS(reasoning_tokens=reasoning),
              input_tokens_details=NS(cached_tokens=cached, cache_write_tokens=write))


@pytest.fixture
def openai_mode(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "openai")
    monkeypatch.setenv("OPENAI_MODEL", "gpt-6-luna")
    get_settings.cache_clear()


def test_structured_call_saves_tokens_only(monkeypatch, caplog, openai_mode, usages):
    async def parse(**_):
        return NS(status="completed", output_parsed=POSTING, usage=tokens(), output=[NS(type="message")])
    monkeypatch.setattr(llm, "get_openai_client", lambda: NS(responses=NS(parse=parse)))
    with caplog.at_level("INFO", logger="uvicorn.error"):
        asyncio.run(llm.generate_structured("비밀 글", ExtractedPosting))
    assert usages == [Usage(name="ExtractedPosting", model="gpt-6-luna", input_tokens=100, cached_tokens=10,
                            output_tokens=50, reasoning_tokens=30)]
    assert [r.getMessage() for r in caplog.records] == ["LLM ExtractedPosting 입력=100 캐시=10 출력=50 추론=30"]


def test_failed_answer_is_still_counted(monkeypatch, openai_mode, usages):
    async def parse(**_):
        return NS(status="incomplete", output_parsed=None, usage=tokens(), output=[])
    monkeypatch.setattr(llm, "get_openai_client", lambda: NS(responses=NS(parse=parse)))
    with pytest.raises(RuntimeError):
        asyncio.run(llm.generate_structured("p", ExtractedPosting))
    assert len(usages) == 1  # 답을 못 써도 과금된다


def test_replay_is_not_counted(monkeypatch, tmp_path, usages):
    set_demo_mode(monkeypatch, "replay")
    path = llm._cache_path(llm.cache_key("structured", "ExtractedPosting", None, "p"))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(POSTING.model_dump_json(), encoding="utf-8")
    asyncio.run(llm.generate_structured("p", ExtractedPosting))
    assert usages == []


def test_agent_turn_and_speech_are_counted(client, monkeypatch, fake_openai, usages):
    response = o_response(o_text("안녕"))
    response.usage = tokens()
    fake_openai(response)
    sse(client, "/api/agent/run", {"message": "안녕"})

    async def create(**_):
        return NS(content=b"mp3")
    monkeypatch.setattr(llm, "get_openai_client", lambda: NS(audio=NS(speech=NS(create=create))))
    asyncio.run(llm.generate_speech("질문", "cedar", "차분하게"))
    assert [(u.name, u.input_tokens) for u in usages] == [("agent", 100), ("speech", 0)]


def test_only_search_actions_are_counted(usages):
    call = lambda kind: NS(type="web_search_call", action=NS(type=kind))  # noqa: E731
    usage.record("Found", "gpt-6-luna", NS(usage=tokens(), output=[call("search"), call("open_page"), NS(type="message")]))
    assert usages[0].searches == 1


def test_save_needs_supabase_and_never_raises(monkeypatch):
    sent = []

    class Now:
        def submit(self, fn, row):
            fn(row)

    class Table:
        def insert(self, row):
            sent.append(row)
            raise RuntimeError("테이블 없음")
    monkeypatch.setattr(usage, "_writer", Now())
    monkeypatch.setattr(usage, "get_db", lambda: NS(table=lambda name: Table()))
    for url in ("", "https://test.supabase.co"):
        monkeypatch.setenv("SUPABASE_URL", url)
        monkeypatch.setenv("SUPABASE_SECRET_KEY", "secret")
        get_settings.cache_clear()
        SAVE(Usage(name="Spec", model="m"))
    assert len(sent) == 1 and set(sent[0]) == set(Usage.model_fields)  # 설정이 있을 때만 저장하고, 실패해도 넘어간다


def test_cost_counts_cached_and_written_tokens_once():
    u = Usage(name="Spec", model="gpt-6-luna", input_tokens=1_000_000, cached_tokens=400_000, cache_write_tokens=100_000,
              output_tokens=100_000, searches=2)
    # 일반 50만 $0.05 + 캐시 40만 $0.004 + 캐시 쓰기 10만 $0.0125 + 출력 10만 $0.05 + 검색 2번 $0.02
    assert usage.cost(u) == pytest.approx(0.1365)
    assert usage.cost(Usage(name="Spec", model="모르는 모델")) is None


def test_report_groups_by_feature_and_hides_unknown_prices():
    rows = usage.summarize([Usage(name="speech", model="tts"),
                            *[Usage(name="DraftAnalysis", model="gpt-6-luna", input_tokens=1000, cached_tokens=500,
                                    output_tokens=1000, reasoning_tokens=250)] * 2])
    assert [(r.feature, r.calls, r.unpriced) for r in rows] == [("적합도 분석", 2, 0), ("면접 음성", 1, 1)]
    table = usage.to_markdown(rows)
    assert "| 적합도 분석 | 2 | 2,000 | 50% | 2,000 | 25% | $0.0011 | $0.00056 |" in table
    assert "| 면접 음성 | 1 | 0 | - | 0 | - | 모름 | 모름 |" in table
    assert "| **합계** | 3 |" in table and "호출 1번은 비용에서 뺐다" in table


def test_load_reads_every_page(monkeypatch):
    ranges = []

    class Query:
        def __getattr__(self, _):
            return lambda *args: self

        def range(self, start, end):
            ranges.append(start)
            return self

        def execute(self):
            row = {"id": 1, "at": "2026-12-24T00:00:00+00:00", **Usage(name="Spec", model="m").model_dump()}
            return NS(data=[row] * (1000 if len(ranges) == 1 else 1))
    monkeypatch.setattr(usage, "get_db", Query)
    assert len(usage.load("a", "b")) == 1001 and ranges == [0, 1000]
