"""공고 수집, 웹 검색 결과 정리, 목록과 분석에 합치기 (ADR 0027)."""

import asyncio
import json
from types import SimpleNamespace as NS

import httpx
import pytest

import app.jobs.collect as collect
import app.jobs.routes as routes
import app.jobs.sources as sources
import app.jobs.store as store_module
import app.llm.client as llm
from app.jobs.collected import CollectedPosting
from app.jobs.store import MemoryStore, SupabaseStore, get_store
from app.schemas import Posting
from tests.test_jobs import A, SPEC, draft, fake_llm

RECRUIT = {"company_name": "회사", "deadline": "2099-01-01", "employment": "신입", "job_tags": ["IT/개발"], "divisions": None,
           "status": "open", "sources": [{"url": "https://l/1"}]}
FOUND = {"matches": True, "eligibility": ["Java 경험"], "preferred": [], "duties": ["서버 개발"], "process": [],
         "essay_questions": [], "notes": [], "source_urls": ["https://corp.com/jobs/1"]}


@pytest.fixture(autouse=True)
def isolated(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "")
    get_store.cache_clear()
    monkeypatch.setattr(sources, "_collected", sources._Collected({}))
    monkeypatch.setattr(sources, "_lock", asyncio.Lock())
    for s in sources.SOURCES:
        monkeypatch.setattr(s, "cached", None)
        monkeypatch.setattr(s, "live", False)
        monkeypatch.setattr(s, "expires", 0)
    yield
    get_store.cache_clear()


def serve(monkeypatch, *recruits, pages=None):
    """채용 출처에는 recruits를, 지원 페이지에는 pages의 상태 코드를 돌려준다. 다른 출처는 실패한다."""
    requested = []

    def handler(request):
        url = str(request.url)
        requested.append(url)
        if url == sources.SOURCES[0].url:
            return httpx.Response(200, text=json.dumps({"postings": [{**RECRUIT, "title": f"공고 {r['id']}", **r} for r in recruits]}))
        answer = (pages or {}).get(url, 404 if url.endswith("/robots.txt") else 500)
        return answer if isinstance(answer, httpx.Response) else httpx.Response(answer)
    real = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda **k: real(transport=httpx.MockTransport(handler), **k))
    return requested


def fake_search(monkeypatch, *results):
    """검색 결과를 순서대로 돌려준다. 하나만 주면 계속 그것을 쓴다."""
    prompts, queue = [], list(results)

    async def search(prompt, schema, system, blocked_domains):
        prompts.append(prompt)
        result = queue.pop(0) if len(queue) > 1 else queue[0]
        if isinstance(result, Exception):
            raise result
        return schema.model_validate(result), {"https://corp.com/jobs/1"}
    monkeypatch.setattr(collect, "search_structured", search)
    return prompts


def run(store, **options):
    return asyncio.run(collect.collect(store, **options))


# ---------- 검색 결과 정리 ----------

def details(apply_url="https://corp.com/jobs/1", opened=("https://corp.com/jobs/1",), **over):
    return collect.to_details(collect.Found.model_validate({**FOUND, **over}), set(opened), apply_url)


def test_details_keep_only_filled_fields_and_opened_sources():
    got = details(source_urls=["https://www.corp.com/jobs/1/", "https://made-up.com"])
    assert got == {"지원 자격": "Java 경험", "담당 업무": "서버 개발", "상세 출처": "https://www.corp.com/jobs/1/"}


def test_details_from_other_site_are_marked_unofficial():
    got = details(source_urls=["https://board.com/9"], opened=["https://board.com/9"])
    assert got["상세 출처"] == "공식 페이지 아님, 확인 필요\nhttps://board.com/9"


@pytest.mark.parametrize("over", [{"matches": False}, {"source_urls": []}, {"source_urls": ["https://made-up.com"]},
                                  {"eligibility": [], "duties": []}])
def test_unusable_result_is_not_found(over):
    assert details(**over) == {}


# ---------- 마감 확인 ----------

@pytest.mark.parametrize(("pages", "expected"), [
    ({"https://corp.com/1": 404}, True), ({"https://corp.com/1": 410}, True), ({"https://corp.com/1": 200}, False),
    ({"https://corp.com/1": 403}, None), ({"https://corp.com/1": 429}, None), ({"https://corp.com/1": 500}, None),
    ({"https://corp.com/1": 404, "https://corp.com/robots.txt": 503}, None)])
def test_only_missing_page_counts_as_closed(monkeypatch, pages, expected):
    serve(monkeypatch, pages=pages)

    async def check():
        async with httpx.AsyncClient() as c:
            return await collect.check_closed(c, "https://corp.com/1")
    assert asyncio.run(check()) is expected


def test_page_blocked_by_robots_is_not_opened(monkeypatch):
    robots = httpx.Response(200, text="User-agent: *\nDisallow: /jobs")
    requested = serve(monkeypatch, {"id": "1", "apply_url": "https://corp.com/jobs/1"}, pages={"https://corp.com/robots.txt": robots})
    fake_search(monkeypatch, FOUND)
    store = MemoryStore()
    run(store)
    assert "https://corp.com/jobs/1" not in requested and not store.postings["job-1"].closed


# ---------- 수집 ----------

def test_collect_searches_open_jobs_once(monkeypatch):
    serve(monkeypatch, {"id": "1", "apply_url": "https://corp.com/jobs/1"}, {"id": "2", "apply_url": "https://corp.com/jobs/2"},
          pages={"https://corp.com/jobs/1": 200, "https://corp.com/jobs/2": 404})
    prompts = fake_search(monkeypatch, FOUND)
    store = MemoryStore()
    r = run(store)
    assert (r.collected, r.closed, r.targets, r.found, r.failed_sources) == (2, 1, 1, 1, ["공모전", "부트캠프"])
    assert store.postings["job-2"].closed and "https://corp.com/jobs/1" in prompts[0]
    first = store.postings["job-1"]
    assert first.details["지원 자격"] == "Java 경험" and first.prompt_version == collect.PROMPT_VERSION and first.model

    fake_search(monkeypatch, {**FOUND, "eligibility": ["다른 문구"]})
    assert run(store).targets == 0  # 다시 실행해도 결과가 바뀌지 않는다
    assert store.postings["job-1"].details == first.details

    monkeypatch.setattr(collect, "PROMPT_VERSION", collect.PROMPT_VERSION + 1)
    assert run(store).found == 1 and store.postings["job-1"].details["지원 자격"] == "다른 문구"


def test_failed_search_is_retried_next_time(monkeypatch):
    serve(monkeypatch, {"id": "1", "apply_url": None}, {"id": "2", "apply_url": None})
    fake_search(monkeypatch, RuntimeError("boom"), FOUND)
    store = MemoryStore()
    r = run(store)
    assert (r.found, r.missing) == (1, ["회사 - 공고 1"])
    assert run(store).targets == 1


def test_failed_research_keeps_old_details(monkeypatch):
    serve(monkeypatch, {"id": "1", "apply_url": None})
    fake_search(monkeypatch, FOUND)
    store = MemoryStore()
    run(store)
    monkeypatch.setattr(collect, "PROMPT_VERSION", collect.PROMPT_VERSION + 1)
    fake_search(monkeypatch, RuntimeError("boom"))
    run(store)
    assert store.postings["job-1"].details["지원 자격"] == "Java 경험"


def test_dry_run_and_limit(monkeypatch):
    serve(monkeypatch, *({"id": str(i), "apply_url": None} for i in range(3)), {"id": "old", "apply_url": None, "deadline": "2020-01-01"})
    prompts = fake_search(monkeypatch, FOUND)
    store = MemoryStore()
    assert run(store, dry_run=True).targets == 3
    assert store.postings == {} and prompts == []
    assert run(store, limit=2).found == 2 and len(prompts) == 2


# ---------- 목록과 분석에 합치기 ----------

def row(id="job-1", last_seen="2026-12-24", **over):
    p = Posting(id=id, type="job", org="회사", title="서버", deadline="2099-01-01", tags=[], url=None, apply_url=None,
                source="테스트", details={"모집 분야": "개발"})
    return CollectedPosting(**{"posting": p, "last_seen": last_seen, "details": {"지원 자격": "Java"}, **over})


def test_list_shows_collected_details_and_closed(monkeypatch):
    serve(monkeypatch, {"id": "1", "apply_url": None, "divisions": [{"name": "개발"}]}, {"id": "2", "apply_url": None})
    get_store().put_postings([row(closed=True)])
    got = {p.id: p for p in asyncio.run(sources.load_postings()).postings}
    assert got["job-1"].details == {"모집 분야": "개발", "지원 자격": "Java"} and got["job-1"].closed
    assert got["job-2"].details == {} and not got["job-2"].closed


def test_source_failure_uses_last_collected_postings(monkeypatch):
    async def fail(client, source):
        raise httpx.ConnectError("down")
    monkeypatch.setattr(sources, "fetch", fail)
    get_store().put_postings([row("job-1"), row("job-2", last_seen="2026-12-01")])  # 2는 출처에서 이미 사라졌다
    got = asyncio.run(sources.load_postings())
    assert [p.id for p in got.postings if p.type == "job"] == ["job-1"]
    assert not next(s for s in got.sources if s.name == "채용·인턴").live


def test_list_works_when_table_is_missing(monkeypatch):
    serve(monkeypatch, {"id": "1", "apply_url": None})
    monkeypatch.setattr(MemoryStore, "list_postings", lambda self: 1 / 0)
    assert "job-1" in [p.id for p in asyncio.run(sources.load_postings()).postings]


def test_analyze_uses_details_found_after_saving(client, monkeypatch):
    serve(monkeypatch, {"id": "1", "apply_url": None})
    client.put("/api/spec", json=SPEC, headers=A)
    client.post("/api/saved", json={"posting_id": "job-1"}, headers=A)
    prompts = fake_llm(monkeypatch, draft())
    assert client.post("/api/saved/job-1/analyze", json={}, headers=A).json()["analysis"]["basis"] == "estimated"

    async def found():
        return {"job-1": row()}
    monkeypatch.setattr(routes, "collected", found)
    s = client.post("/api/saved/job-1/analyze", json={}, headers=A).json()
    assert s["analysis"]["basis"] == "original" and s["posting"]["details"]["지원 자격"] == "Java" and "Java" in prompts[-1]


# ---------- Supabase와 OpenAI 요청 형태 ----------

def test_supabase_reads_every_page(monkeypatch):
    rows = [{"id": f"job-{i:04}", "data": row(f"job-{i:04}").model_dump()} for i in range(1001)]
    ranges = []

    class Query:
        def table(self, name):
            assert name == "postings"
            return self

        def select(self, _):
            return self
        order = select

        def range(self, start, end):
            ranges.append((start, end))
            return NS(execute=lambda: NS(data=rows[start:end + 1]))
    monkeypatch.setattr(store_module, "get_db", Query)
    assert len(SupabaseStore().list_postings()) == 1001 and ranges == [(0, 999), (1000, 1999)]


def test_search_returns_opened_pages_only(monkeypatch):
    calls = []

    async def parse(**kwargs):
        calls.append(kwargs)
        action = lambda type, url=None: NS(type="web_search_call", action=NS(type=type, url=url))  # noqa: E731
        return NS(status="completed", output_parsed=collect.Found.model_validate(FOUND),
                  output=[action("search"), action("open_page", "https://a"), action("open_page"), NS(type="message")])
    monkeypatch.setattr(llm, "get_openai_client", lambda: NS(responses=NS(parse=parse)))
    _, opened = asyncio.run(llm.search_structured("p", collect.Found, "s", ["linkareer.com"]))
    assert opened == {"https://a"} and calls[0]["tools"][0]["filters"] == {"blocked_domains": ["linkareer.com"]}
