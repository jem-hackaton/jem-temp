"""자소서: 근거 확인, 채점, 개선과 되돌리기, 비슷한 문항 재사용."""

import pytest

import app.jobs.writing as writing
from app.jobs.store import get_store
from app.jobs.writing import DraftEvaluation, DraftText
from app.schemas import (Analysis, Card, CardSource, Documents, EssayQuestion, Plan, Posting, SavedPosting, Spec, Writing)

A = {"X-User-Id": "00000000-0000-4000-8000-00000000000a"}
B = {"X-User-Id": "00000000-0000-4000-8000-00000000000b"}
USER = A["X-User-Id"]
SPEC = Spec(name=None, school=None, major=None, grade=None, gpa=None, desired_roles=[], skills=["Java"], projects=[],
            experiences=["API 응답 800ms를 120ms로 개선"], certificates=[], awards=[], languages=[], links=[])
URL = "/api/saved/a/documents"
QUESTIONS = "/api/saved/a/questions"


def saved(id="a", questions=("협업 경험(700자)",), type="job") -> SavedPosting:
    return SavedPosting(
        posting=Posting(id=id, type=type, org=f"회사{id}", title="공고", deadline=None, tags=[], url=None,
                        apply_url=None, source="테스트", details={}),
        saved_at="2027-01-01",
        analysis=Analysis(summary="", basis="original", score=None, requirements=[], essay_questions=list(questions), schedule=[]))


def put_question(posting_id, text, limit=None):
    get_store().put_documents(USER, posting_id, Documents(questions=[EssayQuestion(id="q1", text=text, limit=limit)]))


@pytest.fixture(autouse=True)
def isolated(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "")
    get_store.cache_clear()
    get_store().put_saved(USER, saved())
    get_store().put_spec(USER, SPEC)
    put_question("a", "협업 경험(700자)")
    yield
    get_store.cache_clear()


def fake_llm(monkeypatch, sentences=(("응답을 120ms로 줄였습니다.", ["S2"]),), scores=(10,)):
    prompts, left = [], list(scores)

    async def generate(prompt, schema, system=None):
        prompts.append(prompt)
        if schema is DraftText:
            return DraftText.model_validate({"sentences": [
                {"text": t, "evidence_ids": ids, "line_break": False} for t, ids in sentences]})
        c = {"score": left.pop(0) if len(left) > 1 else left[0], "reason": "이유", "suggestion": "숫자를 넣으세요"}
        return DraftEvaluation.model_validate(
            {**dict.fromkeys(("job_fit", "specificity", "keywords", "writing"), c), "questions": ["원인은 무엇이었나요?"] * 5})
    monkeypatch.setattr(writing, "generate_structured", generate)
    return prompts


def post(client, action, question="협업 경험(700자)", id="a", **body):
    return client.post(f"/api/saved/{id}/documents", json={"action": action, "question": question, **body}, headers=A)


def test_only_real_evidence_counts(client, monkeypatch):
    fake_llm(monkeypatch, [("응답을 120ms로 줄였습니다. [S2]", ["S2", "S9"]), ("사용자가 5,000명 늘었습니다.", ["S2"]), ("기여하겠습니다.", [])])
    r = post(client, "draft").json()
    assert [bool(e["sources"]) for e in r["evidence"]] == [True, False, False]  # 스펙에 없는 숫자는 근거로 인정하지 않는다
    assert "[S2]" not in r["text"]
    assert client.get(URL, headers=A).json()["essays"]["협업 경험(700자)"]["text"] == r["text"]


def test_memo_is_usable_as_evidence(client, monkeypatch):
    prompts = fake_llm(monkeypatch, [("팀원 4명과 했습니다.", ["M"])])
    r = post(client, "draft", note="팀원 4명과 했다").json()
    assert r["evidence"][0]["sources"] == ["내 메모: 팀원 4명과 했다"] and "[M]" in prompts[0]


def test_improve_shows_real_score_change_and_can_be_undone(client, monkeypatch):
    fake_llm(monkeypatch, scores=[12, 20])
    r = post(client, "improve", text="제가 고친 글").json()
    assert (r["previous"]["text"], r["previous"]["evaluation"]["score"], r["evaluation"]["score"]) == ("제가 고친 글", 48, 80)
    r = post(client, "restore").json()
    assert (r["text"], r["evaluation"]["score"], r["previous"]) == ("제가 고친 글", 48, None)
    assert post(client, "restore").status_code == 409


def test_score_is_clamped(client, monkeypatch):
    fake_llm(monkeypatch, scores=[99])
    got = post(client, "evaluate", text="글").json()["evaluation"]
    assert (got["score"], len(got["questions"])) == (100, 3)


def test_similar_question_reuses_existing_answer(client, monkeypatch):
    get_store().put_saved(USER, saved("b", ["협업 사례"]))
    put_question("b", "협업 사례")
    get_store().put_plan(USER, Plan(cards=[Card(id="c", kind="essay", title="협업", hours=4, steps=[], sources=[
        CardSource(posting_id="a", text="협업 경험(700자)"), CardSource(posting_id="b", text="협업 사례")])]))
    prompts = fake_llm(monkeypatch)
    assert post(client, "draft", note="문서를 만들었다").json()["adapted_from"] is None
    r = post(client, "draft", "협업 사례", "b").json()
    assert r["adapted_from"] == "회사a" and "비슷한 문항에 이미 쓴 답" in prompts[-1]
    assert r["note"] == "문서를 만들었다" and "[M] 내 메모: 문서를 만들었다" in prompts[-1]  # 그 답의 경험도 사실로 넘긴다


def test_questions_start_empty_even_if_posting_has_them(client):
    get_store().put_saved(USER, saved("b", ["공고에 적힌 문항"]))
    assert client.get("/api/saved/b/documents", headers=A).json()["questions"] == []


def test_add_edit_and_delete_question(client, monkeypatch):
    fake_llm(monkeypatch)
    v = client.post(QUESTIONS, json={"text": " 지원 동기 ", "limit": 500}, headers=A).json()
    q = v["questions"][1]
    assert (q["text"], q["limit"]) == ("지원 동기", 500)
    text = post(client, "draft", "지원 동기").json()["text"]

    url = f"{QUESTIONS}/{q['id']}"
    v = client.put(url, json={"text": "지원 이유", "limit": None}, headers=A).json()
    assert v["questions"][1] == {"id": q["id"], "text": "지원 이유", "limit": None}
    assert {k: w["text"] for k, w in v["essays"].items()} == {"지원 이유": text}  # 답은 고친 문항으로 이어진다

    assert client.delete(url, headers=A).json()["essays"] == {}
    v = client.get(URL, headers=A).json()
    assert [q["text"] for q in v["questions"]] == ["협업 경험(700자)"] and v["essays"] == {}


def test_rejects_bad_questions(client):
    assert client.post(QUESTIONS, json={"text": "협업 경험(700자)"}, headers=A).status_code == 409
    assert client.post(QUESTIONS, json={"text": " "}, headers=A).status_code == 422
    assert client.post(QUESTIONS, json={"text": "동기", "limit": 0}, headers=A).status_code == 422
    assert client.put(f"{QUESTIONS}/none", json={"text": "동기"}, headers=A).status_code == 404
    assert client.delete(f"{QUESTIONS}/none", headers=A).status_code == 404
    assert client.post(QUESTIONS, json={"text": "동기"}, headers=B).status_code == 404


def test_answers_from_before_questions_were_typed_stay_visible(client):
    get_store().put_documents(USER, "a", Documents(essays={"예전 문항": Writing(text="예전 답")}))
    [q] = client.get(URL, headers=A).json()["questions"]
    assert q["text"] == "예전 문항"
    v = client.put(f"{QUESTIONS}/{q['id']}", json={"text": "예전 문항", "limit": 300}, headers=A).json()
    assert v["questions"] == [{**q, "limit": 300}] and v["essays"]["예전 문항"]["text"] == "예전 답"


def test_too_long_draft_is_shortened_once(client, monkeypatch):
    put_question("a", "동기", 10)
    drafts, prompts = ["아주 길게 쓴 지원 동기입니다.", "짧은 동기입니다."], []

    async def generate(prompt, schema, system=None):
        prompts.append(prompt)
        return DraftText.model_validate({"sentences": [{"text": drafts[len(prompts) - 1], "evidence_ids": [], "line_break": False}]})
    monkeypatch.setattr(writing, "generate_structured", generate)
    assert post(client, "draft", "동기").json()["text"] == "짧은 동기입니다."
    assert "최대 글자 수: 10자" in prompts[0] and len(prompts) == 2


def test_question_deleted_while_writing_stays_deleted(client, monkeypatch):
    async def generate(prompt, schema, system=None):
        get_store().put_documents(USER, "a", Documents())  # 쓰는 동안 문항을 지웠다
        return DraftText.model_validate({"sentences": [{"text": "글", "evidence_ids": [], "line_break": False}]})
    monkeypatch.setattr(writing, "generate_structured", generate)
    assert post(client, "draft").status_code == 409
    assert client.get(URL, headers=A).json()["questions"] == []


def test_essays_are_deleted_with_posting(client, monkeypatch):
    fake_llm(monkeypatch)
    post(client, "draft")
    assert client.get(URL, headers=A).json()["essays"]
    client.delete("/api/saved/a", headers=A)
    get_store().put_saved(USER, saved())
    assert client.get(URL, headers=A).json()["essays"] == {}


def test_rejects_bad_requests(client):
    assert post(client, "draft", "없는 문항").status_code == 404
    assert post(client, "draft", None).status_code == 422
    assert post(client, "evaluate", text=" ").status_code == 422
    assert client.get(URL, headers=B).status_code == 404
    get_store().specs.clear()
    assert post(client, "draft").status_code == 409
