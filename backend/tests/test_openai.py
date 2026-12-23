"""LLM_PROVIDER=openai 경로: 같은 SSE 계약과 승인 흐름이 Responses API 형식으로 동작하는지."""

from conftest import o_call, o_refusal, o_response, o_text, sse, types

SUBMIT = {"title": "휴학 신청서", "content": "본문"}


def _sid(events):
    return next(e["session_id"] for e in events if e["type"] == "session")


def test_text_answer(client, fake_openai):
    fake = fake_openai(o_response(o_text("안녕하세요")))
    events = sse(client, "/api/agent/run", {"message": "안녕"})
    assert "".join(e["delta"] for e in events if e["type"] == "text") == "안녕하세요"
    assert types(events)[-1] == "done"
    call = fake.calls[0]
    assert call["store"] is False and "reasoning" not in call  # 추론 강도는 보내지 않는다
    assert {t["name"] for t in call["tools"]} == {"get_profile", "search_knowledge", "submit_document"}
    assert all(t["type"] == "function" and t["strict"] for t in call["tools"])


def test_tool_approval_and_history(client, fake_openai):
    fake = fake_openai(
        o_response(o_text("확인할게요."), o_call("c1", "get_profile", {}), o_call("c2", "submit_document", SUBMIT)),
        o_response(o_text("제출 완료!")),
        o_response(o_text("다음 학기부터예요.")),
    )
    events = sse(client, "/api/agent/run", {"message": "휴학 신청서 내줘"})
    approval = events[-1]
    assert approval["type"] == "approval_request" and approval["payload"] == SUBMIT

    events = sse(client, "/api/agent/approve", {"session_id": approval["session_id"], "approved": True})
    assert types(events)[-1] == "done"
    # 이전 응답 항목 + 두 도구 결과가 call_id로 이어져 다시 전송된다
    sent = fake.calls[1]["input"]
    assert sent[0] == {"role": "user", "content": "휴학 신청서 내줘"}
    assert [i["call_id"] for i in sent if i.get("type") == "function_call_output"] == ["c1", "c2"]
    assert "previous_response_id" not in fake.calls[1]

    sse(client, "/api/agent/run", {"message": "언제부터?", "session_id": approval["session_id"]})
    assert fake.calls[2]["input"][-1] == {"role": "user", "content": "언제부터?"}
    assert len(fake.calls[2]["input"]) > len(sent)


def test_rejection_and_bad_arguments(client, fake_openai):
    fake = fake_openai(
        o_response(o_call("c1", "search_knowledge", "{not json"), o_call("c2", "submit_document", SUBMIT)),
        o_response(o_text("알겠어요.")),
    )
    sid = _sid(sse(client, "/api/agent/run", {"message": "제출해줘"}))
    sse(client, "/api/agent/approve", {"session_id": sid, "approved": False, "feedback": "제목 수정"})
    outputs = {i["call_id"]: i["output"] for i in fake.calls[1]["input"] if i.get("type") == "function_call_output"}
    assert "INVALID_INPUT" in outputs["c1"] and "제목 수정" in outputs["c2"]


def test_refusal_and_incomplete(client, fake_openai):
    fake_openai(o_response(o_refusal()), o_response(o_call("c1", "get_profile", {}), status="incomplete",
                                                    reason="max_output_tokens"),
                o_response(o_text("새로")))
    assert types(sse(client, "/api/agent/run", {"message": "?"}))[-1] == "error"
    sid = _sid(events := sse(client, "/api/agent/run", {"message": "길게"}))
    assert events[-1]["type"] == "error"
    # 결과 없는 도구 호출이 남은 세션은 새로 시작한다
    events = sse(client, "/api/agent/run", {"message": "다시", "session_id": sid})
    assert types(events)[0] == "notice"


def test_missing_openai_key(client, fake_openai, monkeypatch):
    import openai

    import app.agent.loop as loop

    def boom():
        raise openai.OpenAIError("The api_key client option must be set")
    monkeypatch.setattr(loop, "get_openai_client", boom)
    assert types(sse(client, "/api/agent/run", {"message": "안녕"}))[-1] == "error"
