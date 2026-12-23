from conftest import set_demo_mode, sse, text, tool_use, turn, types

SUBMIT = {"title": "휴학 신청서", "content": "본문"}


def test_answer_without_tools(client, fake_claude):
    fake_claude(turn(text("안녕하세요")))
    events = sse(client, "/api/agent/run", {"message": "안녕"})
    assert types(events)[0] == "session"
    assert "".join(e["delta"] for e in events if e["type"] == "text") == "안녕하세요"
    assert types(events)[-1] == "done"


def test_tool_then_approval_then_done(client, fake_claude):
    fake = fake_claude(
        turn(text("확인할게요."), tool_use("t1", "get_profile", {}), tool_use("t2", "submit_document", SUBMIT)),
        turn(text("제출 완료!")),
    )
    events = sse(client, "/api/agent/run", {"message": "휴학 신청서 내줘"})

    # 승인 필요 없는 도구는 바로 실행되고, 제출 도구에서 멈춘다
    steps = {e["step_id"]: e["status"] for e in events if e["type"] == "step"}
    assert steps["t1"] == "done" and "t2" not in steps
    approval = events[-1]
    assert approval["type"] == "approval_request"
    assert approval["tool"] == "submit_document" and approval["payload"] == SUBMIT
    assert len(fake.calls) == 1

    events = sse(client, "/api/agent/approve", {"session_id": approval["session_id"], "approved": True})
    assert any(e["type"] == "step" and e["step_id"] == "t2" and e["status"] == "done" for e in events)
    assert types(events)[-1] == "done"

    # 두 도구 결과가 한 user 메시지에 함께 전달돼야 한다
    last_user = fake.calls[1]["messages"][-1]
    assert last_user["role"] == "user"
    assert [r["tool_use_id"] for r in last_user["content"]] == ["t1", "t2"]


def test_rejection_is_reported_to_claude(client, fake_claude):
    fake = fake_claude(turn(tool_use("t1", "submit_document", SUBMIT)), turn(text("알겠어요.")))
    sid = sse(client, "/api/agent/run", {"message": "제출해줘"})[-1]["session_id"]

    events = sse(client, "/api/agent/approve", {"session_id": sid, "approved": False, "feedback": "제목 수정"})
    assert any(e["type"] == "step" and e["status"] == "error" for e in events)
    result = fake.calls[1]["messages"][-1]["content"][0]
    assert result["is_error"] is True and "제목 수정" in result["content"]


def test_invalid_tool_input_goes_back_as_error(client, fake_claude):
    fake = fake_claude(turn(tool_use("t1", "search_knowledge", {"wrong": 1})), turn(text("다시 해볼게요.")))
    events = sse(client, "/api/agent/run", {"message": "검색"})
    assert types(events)[-1] == "done"
    result = fake.calls[1]["messages"][-1]["content"][0]
    assert result["is_error"] is True and "INVALID_INPUT" in result["content"]


def test_refusal_becomes_error_event(client, fake_claude):
    fake_claude(turn(stop_reason="refusal"))
    events = sse(client, "/api/agent/run", {"message": "?"})
    assert types(events)[-1] == "error"


def test_unknown_session(client):
    events = sse(client, "/api/agent/approve", {"session_id": "nope", "approved": True})
    assert types(events) == ["error"]


def test_missing_credentials_does_not_break_stream(client, monkeypatch):
    import app.agent.loop as loop

    def boom():
        raise TypeError("Could not resolve authentication method")
    monkeypatch.setattr(loop, "get_client", boom)
    events = sse(client, "/api/agent/run", {"message": "안녕"})
    assert types(events)[-1] == "error"


def test_record_then_replay_without_api(client, fake_claude, monkeypatch):
    set_demo_mode(monkeypatch, "record")
    fake_claude(turn(tool_use("t1", "submit_document", SUBMIT)), turn(text("녹화된 답변")))
    sid = sse(client, "/api/agent/run", {"message": "녹화"})[-1]["session_id"]
    recorded = sse(client, "/api/agent/approve", {"session_id": sid, "approved": True})

    # 재생 모드에서는 API를 전혀 부르지 않아야 한다
    set_demo_mode(monkeypatch, "replay")
    fake_claude()  # 턴이 없으므로 호출되면 IndexError
    first = sse(client, "/api/agent/run", {"message": "녹화"})
    new_sid = first[-1]["session_id"]
    assert new_sid != sid and first[0]["session_id"] == new_sid
    replayed = sse(client, "/api/agent/approve", {"session_id": new_sid, "approved": True})
    assert types(replayed) == types(recorded)
    assert types(replayed)[-1] == "done"


def test_replay_without_recording_reports_error(client, monkeypatch):
    set_demo_mode(monkeypatch, "replay")
    events = sse(client, "/api/agent/run", {"message": "녹화 안 한 질문"})
    assert types(events) == ["error"]
