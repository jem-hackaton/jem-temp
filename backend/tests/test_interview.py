"""AI 면접: 꼬리 질문, 진행 상태 저장, 종합 피드백."""

import pytest

import app.jobs.interview as interview
from app.jobs.interview import DraftFollowUp, DraftQuestions, DraftReport
from app.jobs.store import get_store
from app.schemas import Posting, SavedPosting, Spec, Writing

A = {"X-User-Id": "00000000-0000-4000-8000-00000000000a"}
USER = A["X-User-Id"]


@pytest.fixture(autouse=True)
def isolated(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "")
    get_store.cache_clear()
    get_store().put_saved(USER, SavedPosting(saved_at="2027-01-01", posting=Posting(
        id="a", type="job", org="회사", title="백엔드", deadline=None, tags=[], url=None, apply_url=None, source="테스트", details={})))
    get_store().put_spec(USER, Spec(name=None, school=None, major=None, grade=None, gpa=None, desired_roles=[], skills=["Java"],
                                    projects=[], experiences=[], certificates=[], awards=[], languages=[], links=[]))
    yield
    get_store.cache_clear()


@pytest.fixture
def llm(monkeypatch):
    state = {"follow": False, "fail_report": False, "prompts": []}

    async def generate(prompt, schema, system=None):
        state["prompts"].append(prompt)
        if schema is DraftQuestions:
            return DraftQuestions.model_validate({"questions": [{"kind": "기술", "question": f"질문{n}"} for n in range(6)]})
        if schema is DraftFollowUp:
            return DraftFollowUp(needed=state["follow"], question="왜요?" if state["follow"] else "")
        assert schema is DraftReport
        if state["fail_report"]:
            raise RuntimeError
        n = prompt.count("\n답: ")
        return DraftReport.model_validate({"summary": "총평", "strengths": ["강점"] * 5, "improvements": [], "feedback": [
            {"score": 200 if i == 0 else 50, "good": "", "improve": "", "example": ""} for i in range(n)]})
    monkeypatch.setattr(interview, "generate_structured", generate)
    return state


def post(client, action, **body):
    return client.post("/api/saved/a/interview", json={"action": action, **body}, headers=A)


def test_four_questions_then_report(client, llm):
    v = post(client, "start").json()
    assert ([t["question"] for t in v["turns"]], v["remaining"]) == (["질문0"], 3)  # 다음 질문은 미리 보여 주지 않는다
    for n in range(3):
        v = post(client, "answer", answer=f"답{n}").json()
        assert v["report"] is None and all(t["feedback"] is None for t in v["turns"])
    v = post(client, "answer", answer="답3").json()
    assert len(v["turns"]) == 4 and v["report"]["score"] == round((100 + 50 * 3) / 4) and len(v["report"]["strengths"]) == 3
    assert client.get("/api/saved/a/documents", headers=A).json()["interview"] == v
    assert post(client, "answer", answer="또").status_code == 409


def test_follow_ups_are_limited(client, llm):
    llm["follow"] = True
    v = post(client, "start").json()
    while not v["report"]:
        v = post(client, "answer", answer="답").json()
    assert [t["kind"] for t in v["turns"]] == ["기술", "꼬리 질문", "기술", "꼬리 질문", "기술", "기술"]


def test_can_finish_early_but_not_without_answers(client, llm):
    post(client, "start")
    assert post(client, "finish").status_code == 409
    post(client, "answer", answer="답")
    v = post(client, "finish").json()
    assert len(v["turns"]) == 1 and v["report"]["score"] == 100


def test_failed_report_keeps_answers(client, llm):
    post(client, "start")
    for _ in range(3):
        post(client, "answer", answer="답")
    llm["fail_report"] = True
    assert post(client, "answer", answer="마지막 답").status_code == 502
    llm["fail_report"] = False
    v = post(client, "finish").json()
    assert v["turns"][-1]["answer"] == "마지막 답" and v["report"]


def test_interviewer_reads_my_essay(client, llm):
    docs = get_store().get_documents(USER, "a")
    docs.essays["동기"] = Writing(text="응답 형식을 통일했습니다")
    get_store().put_documents(USER, "a", docs)
    post(client, "start")
    assert "응답 형식을 통일했습니다" in llm["prompts"][0]
    assert get_store().get_documents(USER, "a").essays["동기"]


def test_rejects_bad_requests(client, llm):
    assert post(client, "answer", answer="답").status_code == 409
    post(client, "start")
    assert post(client, "answer", answer=" ").status_code == 422
