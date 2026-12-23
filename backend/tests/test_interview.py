"""AI 면접: 꼬리 질문, 진행 상태 저장, 종합 피드백."""

import pytest

import app.jobs.interview as interview
from app.jobs.interview import DraftFollowUp, DraftQuestions, DraftReport
from app.jobs.store import get_store
from app.schemas import Documents, Posting, SavedPosting, Spec, Writing

A = {"X-User-Id": "00000000-0000-4000-8000-00000000000a"}
USER = A["X-User-Id"]


@pytest.fixture(autouse=True)
def isolated(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "")
    get_store.cache_clear()
    get_store().put_saved(USER, SavedPosting(saved_at="2027-01-01", posting=Posting(
        id="a", type="job", org="회사", title="백엔드", deadline=None, tags=[], url=None, apply_url=None, source="테스트", details={})))
    get_store().put_spec(USER, Spec.model_validate({"skills": ["Java"]}))
    yield
    get_store.cache_clear()


@pytest.fixture
def llm(monkeypatch):
    state = {"follow": False, "fail_report": False, "prompts": [], "systems": []}

    async def generate(prompt, schema, system=None):
        state["prompts"].append(prompt)
        state["systems"].append(system)
        if schema is DraftQuestions:
            return DraftQuestions.model_validate({"questions": [{"kind": "기술", "question": f"질문{n}"} for n in range(6)]})
        if schema is DraftFollowUp:
            return DraftFollowUp(needed=state["follow"], question="왜요?" if state["follow"] else "")
        assert schema is DraftReport
        if state["fail_report"]:
            raise RuntimeError
        n = prompt.count("\n답: ")
        return DraftReport.model_validate({"summary": "총평", "strengths": ["강점"] * 5, "improvements": [], "manner": "시선 총평", "feedback": [
            {"score": 200 if i == 0 else 50, "good": "", "improve": "", "example": "", "manner": "시선을 피했어요"} for i in range(n)]})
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
    docs = client.get("/api/saved/a/documents", headers=A).json()
    assert v["id"] and v["at"] and (docs["interview"], docs["interviews"]) == (None, [v])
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


def test_new_interview_keeps_past_records(client, llm):
    ids = []
    for n in range(2):
        post(client, "start")
        post(client, "answer", answer=f"답{n}")
        ids.append(post(client, "finish").json()["id"])
    v = post(client, "start").json()
    docs = client.get("/api/saved/a/documents", headers=A).json()
    assert docs["interview"] == v and v["id"] is None
    assert [i["id"] for i in docs["interviews"]] == ids[::-1]  # 최근 것부터


def test_old_single_result_becomes_a_record():
    old = {"interview": {"turns": [], "report": {"score": 70, "summary": "", "strengths": [], "improvements": []}}}
    docs = Documents.model_validate(old)
    assert docs.interview is None and [(i.id, i.at, i.report.score) for i in docs.interviews] == [("first", None, 70)]
    assert Documents.model_validate(docs.model_dump()) == docs  # 다시 읽어도 늘지 않는다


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


CAM = {"seconds": 30, "face": 1, "gaze": 0.5, "head_tilt": 4, "head_motion": 2, "smile": 0.1, "stiff": 0.2,
       "shoulder_tilt": 3, "slouch": 0}


def test_manner_feedback_uses_measured_signals(client, llm):
    post(client, "start")
    post(client, "answer", answer="답", signals=CAM)
    post(client, "answer", answer="글로 쓴 답")  # 웹캠을 끈 답
    v = post(client, "answer", answer="말한 답", signals={**CAM, "seconds": 90, "gaze": 0.9, "chars_per_min": 300, "fillers": 4}).json()
    assert v["turns"][0]["signals"]["gaze"] == 0.5 and v["turns"][1]["signals"] is None
    v = post(client, "finish").json()
    report, turns = v["report"], v["turns"]
    assert "정면 응시 50%" in llm["prompts"][-1] and "군말 4회" in llm["prompts"][-1] and "말 속도" in llm["systems"][-1]
    assert [t["feedback"]["manner"] for t in turns] == ["시선을 피했어요", None, "시선을 피했어요"]  # 수치가 없는 답엔 조언을 붙이지 않는다
    assert report["manner"] == "시선 총평" and report["score"] == round((100 + 50 * 2) / 3)  # 태도는 점수에 넣지 않는다
    s = report["signals"]
    assert (s["seconds"], s["gaze"], s["chars_per_min"], s["fillers"]) == (120, 0.8, 300, 4)  # 답한 시간으로 가중 평균


def test_no_signals_means_no_manner(client, llm):
    post(client, "start")
    post(client, "answer", answer="답")
    v = post(client, "finish").json()
    assert v["report"]["manner"] is None and v["report"]["signals"] is None and v["turns"][0]["feedback"]["manner"] is None
    assert "태도 수치" not in llm["prompts"][-1]


def test_rejects_impossible_signals(client, llm):
    post(client, "start")
    assert post(client, "answer", answer="답", signals={**CAM, "gaze": 2}).status_code == 422


def test_voice_reads_only_current_question(client, llm, monkeypatch):
    read = []

    async def speech(text, voice, style):
        read.append(text)
        return b"mp3"
    monkeypatch.setattr(interview, "generate_speech", speech)
    url = "/api/saved/a/interview/voice"
    assert client.post(url, headers=A).status_code == 409  # 시작 전
    post(client, "start")
    r = client.post(url, headers=A)
    assert (r.status_code, r.content, r.headers["content-type"]) == (200, b"mp3", "audio/mpeg")
    post(client, "answer", answer="답")
    client.post(url, headers=A)
    assert read == ["질문0", "질문1"]
    post(client, "finish")
    assert client.post(url, headers=A).status_code == 409  # 끝난 뒤


def test_voice_failure_is_502(client, llm, monkeypatch):
    async def speech(*_):
        raise RuntimeError
    monkeypatch.setattr(interview, "generate_speech", speech)
    post(client, "start")
    assert client.post("/api/saved/a/interview/voice", headers=A).status_code == 502
