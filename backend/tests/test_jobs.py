"""공고 출처 파싱, 사용자별 저장, 갭 분석."""

import json
from types import SimpleNamespace as NS

import httpx
import pytest

import app.jobs.analysis as analysis
import app.jobs.recycle as recycle
import app.jobs.routes as routes
import app.jobs.sources as sources
from app.jobs.store import get_store
from app.schemas import Posting, PostingList, Requirement, Spec

A = {"X-User-Id": "00000000-0000-4000-8000-00000000000a"}
B = {"X-User-Id": "00000000-0000-4000-8000-00000000000b"}
SPEC = {"name": "김세종", "school": "세종대", "major": "컴퓨터공학과", "grade": "3학년", "gpa": None,
        "desired_roles": ["백엔드"], "skills": ["Java", "MySQL"], "projects": [], "experiences": [],
        "certificates": [], "awards": [], "languages": [], "links": []}
POSTING = Posting(id="job-1", type="job", org="회사", title="백엔드 개발자", deadline="2099-01-01", tags=["백엔드"],
                  url="https://example.com", apply_url=None, source="테스트", details={"지원 자격": "Java, Docker"})


@pytest.fixture(autouse=True)
def isolated(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "")
    get_store.cache_clear()

    async def fake_load():
        return PostingList(postings=[POSTING], sources=[])
    monkeypatch.setattr(routes, "load_postings", fake_load)
    yield
    get_store.cache_clear()


def fake_llm(monkeypatch, result):
    prompts = []

    async def generate(prompt, schema, system=None):
        prompts.append(prompt)
        if isinstance(result, Exception):
            raise result
        return schema.model_validate(result)
    monkeypatch.setattr(analysis, "generate_structured", generate)
    return prompts


def draft(*requirements):
    return {"summary": "조언", "essay_questions": [], "schedule": [], "requirements": [
        {"text": t, "kind": k, "status": s, "evidence_ids": e} for t, k, s, e in requirements]}


# ---------- 출처 파싱 ----------

def test_parse_recruit_keeps_open_only():
    base = {"id": "x", "company_name": "안랩", "title": "SW개발", "deadline": None, "employment": "채용연계형 인턴",
            "job_tags": ["IT/개발"], "sources": [{"url": "https://l/1"}], "apply_url": "https://a", "divisions": None}
    got = sources.parse_recruit(json.dumps({"postings": [{**base, "status": "open"}, {**base, "id": "y", "status": "closed"}]}))
    assert [(p.id, p.type, p.deadline) for p in got] == [("job-x", "intern_conversion", None)]


def test_parse_contests_reads_markdown_digest():
    body = ("안내\r\n\r\n### [[데이콘] 해커톤](https://l/9)\r\n**마감** 2027-01-04 (D-3) · **주최** 데이콘 · 외 1곳 · **분야** SW개발/해커톤\r\n"
            "> 소개 글\r\n- 접수: 2026-12-01 \\~ 2027-01-04\r\n- 참가 자격: 대학생\r\n- 링크: [원문](https://l/9)\r\n")
    [p] = sources.parse_contests(json.dumps([{"body": body}, {"body": None}, {"body": body}]))
    assert (p.title, p.org, p.deadline, p.tags) == ("[데이콘] 해커톤", "데이콘 · 외 1곳", "2027-01-04", ["SW개발/해커톤"])
    assert p.details == {"소개": "소개 글", "지원 자격": "대학생"}


def test_parse_bootcamps_filters_it_and_dedupes():
    camp = {"campId": "c", "batchId": "1", "title": "Spring 과정", "batchName": "3기", "regEndDate": "2027-01-02 23:59",
            "industries": ["001"], "keywords": ["Java"], "qualification": "누구나", "costOption": "free", "nested": {"a": 1}}
    data = json.dumps([camp, camp, {**camp, "batchId": "2", "industries": ["005"]}], ensure_ascii=False)
    page = f"<script>self.__next_f.push([1,{json.dumps(data, ensure_ascii=False)}])</script>"
    [p] = sources.parse_bootcamps(page)
    assert (p.title, p.deadline, p.details["비용"]) == ("Spring 과정 3기", "2027-01-02", "무료")


def test_valid_day_accepts_only_calendar_dates():
    assert sources.valid_day("2026-12-30") == "2026-12-30"
    assert [sources.valid_day(d) for d in ("2026-12-98", "20261230", "1월 중", "", None)] == [None] * 5


def test_parse_bootcamps_fails_loudly_when_page_changes():
    with pytest.raises(ValueError):
        sources.parse_bootcamps("<html></html>")


async def _load_with(monkeypatch, handler):
    real = httpx.AsyncClient
    monkeypatch.setattr(sources.httpx, "AsyncClient", lambda **k: real(transport=httpx.MockTransport(handler), **k))
    monkeypatch.setattr(sources, "_lock", sources.asyncio.Lock())
    for s in sources.SOURCES:
        monkeypatch.setattr(s, "cached", None)
        monkeypatch.setattr(s, "live", False)
        monkeypatch.setattr(s, "expires", 0)
    return await sources.load_postings()


def test_source_failure_falls_back_to_snapshot(monkeypatch):
    monkeypatch.setattr(sources, "today", lambda: "2026-12-23")
    got = sources.asyncio.run(_load_with(monkeypatch, lambda r: httpx.Response(500)))
    assert all(not s.live and s.count > 0 for s in got.sources)


def test_expired_postings_are_hidden(monkeypatch):
    monkeypatch.setattr(sources, "today", lambda: "2099-01-01")
    got = sources.asyncio.run(_load_with(monkeypatch, lambda r: httpx.Response(500)))
    assert all(p.deadline is None for p in got.postings)


# ---------- 사용자별 저장 ----------

def test_saved_postings_are_separate_per_user(client):
    assert client.post("/api/saved", json={"posting_id": "job-1"}, headers=A).status_code == 200
    assert [s["posting"]["id"] for s in client.get("/api/me", headers=A).json()["saved"]] == ["job-1"]
    assert client.get("/api/me", headers=B).json()["saved"] == []
    assert client.delete("/api/saved/job-1", headers=B).status_code == 204
    assert len(client.get("/api/me", headers=A).json()["saved"]) == 1
    client.delete("/api/saved/job-1", headers=A)
    assert client.get("/api/me", headers=A).json()["saved"] == []


def test_invalid_deadline_does_not_break_plan(client, monkeypatch):
    monkeypatch.setattr(POSTING, "deadline", "2026-12-98")
    client.post("/api/saved", json={"posting_id": "job-1"}, headers=A)
    view = client.get("/api/plan", headers=A)
    assert view.status_code == 200 and view.json()["budget"]["until"] is None
    assert client.get("/api/insights", headers=A).status_code == 200
    assert recycle._fits(POSTING, 7, 4)
    # 화면에서 "확인 필요"로 알리도록 원래 값은 그대로 보낸다
    assert client.get("/api/me", headers=A).json()["saved"][0]["posting"]["deadline"] == "2026-12-98"


def test_saving_unknown_posting_is_404(client):
    assert client.post("/api/saved", json={"posting_id": "nope"}, headers=A).status_code == 404


def test_import_registers_my_own_posting(client, monkeypatch):
    fake_llm(monkeypatch, {"type": "contest", "org": None, "title": "해커톤", "deadline": "1월 중", "tags": []})
    text = "교내 해커톤 참가자를 모집합니다. " * 3
    s = client.post("/api/saved/import", json={"text": text}, headers=A).json()
    assert s["posting"]["custom"] and s["source_text"] == text
    assert s["posting"]["deadline"] is None  # 날짜 형식이 아니면 버린다
    fake_llm(monkeypatch, {"type": "contest", "org": None, "title": "해커톤", "deadline": "2026-12-98", "tags": []})
    assert client.post("/api/saved/import", json={"text": text}, headers=A).json()["posting"]["deadline"] is None
    assert client.post("/api/saved/import", json={"text": text, "url": "javascript:alert(1)"}, headers=A).status_code == 422


# ---------- 갭 분석 ----------

def _saved_with_spec(client):
    client.put("/api/spec", json=SPEC, headers=A)
    client.post("/api/saved", json={"posting_id": "job-1"}, headers=A)


def test_analyze_needs_spec(client):
    client.post("/api/saved", json={"posting_id": "job-1"}, headers=A)
    assert client.post("/api/saved/job-1/analyze", json={}, headers=A).status_code == 409


def test_analyze_maps_evidence_and_rejects_unsupported_claims(client, monkeypatch):
    _saved_with_spec(client)
    prompts = fake_llm(monkeypatch, draft(
        ("Java", "required", "met", ["S3"]), ("Docker", "required", "met", ["S99"]), ("졸업예정", "required", "check", [])))
    a = client.post("/api/saved/job-1/analyze", json={}, headers=A).json()["analysis"]
    assert "[S3] 기술: Java" in prompts[0]
    assert [(r["status"], r["evidence"]) for r in a["requirements"]] == [("met", ["기술: Java"]), ("gap", []), ("check", [])]
    assert (a["score"], a["basis"]) == (None, "original")  # 판정한 요건이 2개뿐이라 점수를 내지 않는다


def test_bootcamp_curriculum_is_not_sent_as_requirement(client, monkeypatch):
    monkeypatch.setattr(POSTING, "type", "bootcamp")
    _saved_with_spec(client)
    prompts = fake_llm(monkeypatch, draft())
    client.post("/api/saved/job-1/analyze", json={}, headers=A)
    assert "배우는 내용 (요건 아님)" in prompts[0] and '"tags"' not in prompts[0]


def test_spec_change_marks_analysis_stale(client, monkeypatch):
    _saved_with_spec(client)
    fake_llm(monkeypatch, draft(("Java", "required", "met", ["S3"])))
    client.post("/api/saved/job-1/analyze", json={}, headers=A)
    assert not client.put("/api/spec", json=SPEC, headers=A).json()["saved"][0]["analysis"]["stale"]
    changed = client.put("/api/spec", json={**SPEC, "skills": ["Go"]}, headers=A).json()
    assert changed["saved"][0]["analysis"]["stale"]


def test_llm_failure_is_502_and_keeps_saved_posting(client, monkeypatch):
    _saved_with_spec(client)
    fake_llm(monkeypatch, RuntimeError("boom"))
    r = client.post("/api/saved/job-1/analyze", json={}, headers=A)
    assert r.status_code == 502 and "boom" not in r.text
    assert client.get("/api/me", headers=A).json()["saved"][0]["analysis"] is None


def test_score_ignores_unknown_conditions():
    r = lambda kind, status: Requirement(text="t", kind=kind, status=status, evidence=[])  # noqa: E731
    assert analysis.score_of([r("required", "met"), r("certificate", "gap"), r("preferred", "met"), r("required", "check")]) == 60
    assert analysis.score_of([r("required", "met")] * 2 + [r("required", "check")]) is None


# ---------- Supabase 저장소 ----------

def test_supabase_store_scopes_queries_to_user(monkeypatch):
    import app.jobs.store as store
    seen = []

    def handler(request):
        seen.append((request.method, dict(request.url.params), request.content))
        return httpx.Response(200, json=[{"data": SPEC}] if request.method == "GET" else [])

    from postgrest import SyncPostgrestClient
    db = SyncPostgrestClient("https://db.test", http_client=httpx.Client(
        base_url="https://db.test", transport=httpx.MockTransport(handler)))
    monkeypatch.setattr(store, "get_db", lambda: NS(table=db.from_))
    s = store.SupabaseStore()
    assert s.get_spec("u1") == Spec.model_validate(SPEC)
    s.put_spec("u1", Spec.model_validate(SPEC))
    s.delete_saved("u1", "job-1")
    assert seen[0][1]["user_id"] == "eq.u1"
    assert json.loads(seen[1][2])["user_id"] == "u1"
    assert (seen[2][0], seen[2][1]) == ("DELETE", {"user_id": "eq.u1", "posting_id": "eq.job-1"})
