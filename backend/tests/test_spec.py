"""스펙 형식: 예전 데이터 변환, LLM에 보내는 항목, 포트폴리오 PDF."""

from types import SimpleNamespace as NS

import httpx
import pytest

import app.jobs.portfolio as portfolio
import app.jobs.store as store_module
from app.jobs.analysis import spec_items
from app.jobs.store import get_store
from app.schemas import Analysis, Posting, SavedPosting, Spec

A = {"X-User-Id": "00000000-0000-4000-8000-00000000000a"}
B = {"X-User-Id": "00000000-0000-4000-8000-00000000000b"}
USER = A["X-User-Id"]


def pdf(*lines: str) -> bytes:
    """글자가 있는 한 쪽짜리 PDF."""
    body = "BT /F1 12 Tf 14 TL 72 720 Td " + " ".join(f"({x}) Tj T*" for x in lines) + " ET"
    objects = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
               "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
               f"<< /Length {len(body)} >>\nstream\n{body}\nendstream", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    out, offsets = b"%PDF-1.4\n", []
    for i, o in enumerate(objects, 1):
        offsets.append(len(out))
        out += f"{i} 0 obj\n{o}\nendobj\n".encode()
    table = "".join(f"{x:010d} 00000 n \n" for x in offsets)
    return out + (f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n{table}"
                  f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{len(out)}\n%%EOF").encode()


@pytest.fixture(autouse=True)
def store(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "")
    get_store.cache_clear()
    yield get_store()
    get_store.cache_clear()


def upload(client, data: bytes, headers=A, name="내 포트폴리오.pdf"):
    return client.put("/api/spec/portfolio", files={"file": (name, data, "application/pdf")}, headers=headers)


def put_analyzed(store):
    store.put_saved(USER, SavedPosting(saved_at="2027-01-01", posting=Posting(
        id="a", type="job", org=None, title="공고", deadline=None, tags=[], url=None, apply_url=None, source="", details={}),
        analysis=Analysis(summary="", basis="original", score=None, requirements=[], essay_questions=[], schedule=[])))


def stale(client) -> bool:
    return client.get("/api/me", headers=A).json()["saved"][0]["analysis"]["stale"]


def test_reads_spec_saved_in_the_old_shape():
    s = Spec.model_validate({
        "name": "김세종", "school": "세종대", "major": "컴공", "grade": "4학년 졸업 예정", "gpa": "3.62/4.5", "desired_roles": ["백엔드"],
        "skills": ["Java"], "projects": [{"name": "알리미", "role": None, "stack": [], "outcomes": []}], "experiences": ["동아리 1년"],
        "certificates": ["SQLD"], "awards": ["장려상"], "languages": ["TOEIC Speaking IH", "토익 815", "영어 회화 가능"], "links": []})
    u = s.universities[0]
    assert (s.name, u.name, u.status, u.gpa, u.gpa_max) == ("김세종", "세종대", "졸업예정", "3.62", "4.5")
    assert (s.activities[0].name, s.certificates[0].name, s.awards[0].name) == ("동아리 1년", "SQLD", "장려상")
    assert [(x.test, x.score) for x in s.languages] == [("TOEIC Speaking", "IH"), ("토익", "815"), ("영어 회화 가능", None)]
    assert "알리미" not in s.model_dump_json()
    assert Spec.model_validate(s.model_dump()) == s


def test_personal_details_never_reach_the_llm():
    items = spec_items(Spec.model_validate({
        "name": "김세종", "birth_date": "2003-05-17", "gender": "여", "email": "me@example.com", "phone": "010-1234-5678",
        "military": {"status": "면제", "start": None, "end": None}, "nationality": "대한민국", "veteran": "대상", "disability": "대상",
        "skills": ["Java"], "careers": [{"employment": "인턴", "company": "가온", "department": "개발팀", "start": "2026-01-02", "end": None,
                                         "position": "사원", "duties": "API 개발\n\n배포 자동화"}]}))
    assert list(items.values()) == ["기술: Java", "경력: 가온 (인턴, 개발팀, 사원, 2026-01-02~)", "가온 내용: API 개발", "가온 내용: 배포 자동화"]


def test_only_personal_change_keeps_analysis(client, store):
    client.put("/api/spec", json={"skills": ["Java"]}, headers=A)
    put_analyzed(store)
    client.put("/api/spec", json={"skills": ["Java"], "phone": "010-1234-5678", "disability": "비대상"}, headers=A)
    assert not stale(client)
    client.put("/api/spec", json={"skills": ["Java", "Go"]}, headers=A)
    assert stale(client)


def test_portfolio_is_stored_masked_and_private(client, store):
    data = pdf("Meal alert API", "me@example.com 010-1234-5678")
    client.put("/api/spec", json={"skills": ["Java"]}, headers=A)
    put_analyzed(store)
    spec = upload(client, data).json()["spec"]
    assert spec["portfolio"]["filename"] == "내 포트폴리오.pdf" and spec["skills"] == ["Java"]
    assert "Meal alert API" in spec["portfolio"]["text"]
    assert "example.com" not in spec["portfolio"]["text"] and "1234" not in spec["portfolio"]["text"]
    assert stale(client)
    got = client.get("/api/spec/portfolio", headers=A)
    assert (got.content, got.headers["content-type"]) == (data, "application/pdf")
    assert client.get("/api/spec/portfolio", headers=B).status_code == 404

    # 폼을 저장해도 파일 정보는 서버의 것이 남는다
    kept = client.put("/api/spec", json={"skills": ["Go"], "portfolio": None}, headers=A).json()["spec"]
    assert kept["portfolio"] == spec["portfolio"]
    assert client.delete("/api/spec/portfolio", headers=A).json()["spec"]["portfolio"] is None
    assert client.get("/api/spec/portfolio", headers=A).status_code == 404


def test_portfolio_rejects_wrong_files_and_keeps_unreadable_pdf(client, monkeypatch):
    assert upload(client, b"MZ not a pdf").status_code == 415
    monkeypatch.setattr(portfolio, "MAX_BYTES", 100)
    assert upload(client, b"%PDF-" + b"0" * 100).status_code == 413
    assert upload(client, b"%PDF-1.4 broken").json()["spec"]["portfolio"]["text"] == ""


def test_missing_bucket_is_reported_and_spec_unchanged(client, store, monkeypatch):
    def fail(user, pdf):
        raise RuntimeError("Bucket not found")
    monkeypatch.setattr(store, "put_portfolio", fail)
    r = upload(client, pdf("a"))
    assert r.status_code == 503 and "Bucket" not in r.text
    assert store.get_spec(USER) is None


def test_clean_masks_contacts_but_keeps_other_numbers():
    text = portfolio.clean("02-123-4567 / +82 10 1234 5678\x00\n\n2025-03-01 사용자 300명, 응답 800ms→120ms")
    assert text == "(전화번호) / (전화번호)\n2025-03-01 사용자 300명, 응답 800ms→120ms"
    assert "".join(portfolio.chunks("가" * 150 + "\n" + "나" * 150 + "\n다")) == "가" * 150 + "나" * 150 + " 다"


def test_supabase_files_are_scoped_to_user(monkeypatch):
    from storage3 import SyncStorageClient
    seen = []

    def handler(request):
        seen.append((request.method, request.url.path, request.headers.get("x-upsert"), request.content))
        body = {"Key": "portfolios/u1/portfolio.pdf", "Id": "1"} if request.method == "POST" else [] if request.method == "DELETE" else None
        return httpx.Response(200, json=body) if body is not None else httpx.Response(200, content=b"%PDF-")
    storage = SyncStorageClient("https://db.test/storage/v1/", {}, http_client=httpx.Client(transport=httpx.MockTransport(handler)))
    monkeypatch.setattr(store_module, "get_db", lambda: NS(storage=storage))
    s = store_module.SupabaseStore()
    s.put_portfolio("u1", b"%PDF-1")
    assert s.get_portfolio("u1") == b"%PDF-"
    s.delete_portfolio("u1")
    assert [(m, p) for m, p, *_ in seen[:2]] == [(m, "/storage/v1/object/portfolios/u1/portfolio.pdf") for m in ("POST", "GET")]
    assert seen[0][2] == "true" and b"application/pdf" in seen[0][3]
    assert seen[2][0] == "DELETE" and b"u1/portfolio.pdf" in seen[2][3]
