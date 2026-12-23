"""대화 이어가기, 세션 만료, 재시도 텍스트 제거."""

from conftest import set_demo_mode, sse, text, tool_use, turn, types


def _sid(events):
    return next(e["session_id"] for e in events if e["type"] == "session")


def test_follow_up_keeps_conversation_history(client, fake_claude):
    fake = fake_claude(turn(text("휴학은 학기 개시 전 신청이에요.")), turn(text("서류는 신청서예요.")))
    sid = _sid(sse(client, "/api/agent/run", {"message": "휴학 언제 해?"}))

    events = sse(client, "/api/agent/run", {"message": "서류는?", "session_id": sid})
    assert _sid(events) == sid and types(events)[-1] == "done"
    sent = fake.calls[1]["messages"]
    assert [m["role"] for m in sent] == ["user", "assistant", "user"]
    assert sent[0]["content"] == "휴학 언제 해?" and sent[-1]["content"] == "서류는?"


def test_expired_session_starts_new_with_notice(client, fake_claude):
    fake = fake_claude(turn(text("새로 답할게요.")))
    events = sse(client, "/api/agent/run", {"message": "이어서", "session_id": "gone"})
    assert types(events)[0] == "notice"
    assert _sid(events) != "gone" and types(events)[-1] == "done"
    assert len(fake.calls[0]["messages"]) == 1  # 이전 맥락 없이 시작


def test_new_message_while_approval_pending_is_rejected(client, fake_claude):
    fake_claude(turn(tool_use("t1", "submit_document", {"title": "a", "content": "b"})))
    sid = _sid(sse(client, "/api/agent/run", {"message": "제출해줘"}))
    events = sse(client, "/api/agent/run", {"message": "다른 질문", "session_id": sid})
    assert types(events) == ["error"]


def test_session_broken_by_error_restarts_with_notice(client, fake_claude):
    # tool_use 직후 max_tokens로 끊기면 결과 없는 tool_use가 남아 다음 요청이 API에서 거부된다
    fake = fake_claude(
        turn(tool_use("t1", "search_knowledge", {"query": "휴학"}), stop_reason="max_tokens"),
        turn(text("새로 시작했어요.")),
    )
    sid = _sid(sse(client, "/api/agent/run", {"message": "검색"}))
    events = sse(client, "/api/agent/run", {"message": "다시", "session_id": sid})
    assert types(events)[0] == "notice" and _sid(events) != sid
    assert len(fake.calls[1]["messages"]) == 1


def test_json_retry_resets_streamed_text(client, fake_claude):
    fake_claude(turn(text("초안 😀"), fail_json=True), turn(text("최종 답")))
    events = sse(client, "/api/agent/run", {"message": "해줘"})
    reset = next(e for e in events if e["type"] == "text_reset")
    assert reset["chars"] == len("초안 ".encode("utf-16-le")) // 2 + 2  # 이모지는 UTF-16 2칸
    after = events[events.index(reset) + 1:]
    assert "".join(e["delta"] for e in after if e["type"] == "text") == "최종 답"


def test_multi_turn_record_then_replay(client, fake_claude, monkeypatch):
    set_demo_mode(monkeypatch, "record")
    fake_claude(turn(text("첫 답")), turn(text("둘째 답")))
    sid = _sid(sse(client, "/api/agent/run", {"message": "첫 질문"}))
    sse(client, "/api/agent/run", {"message": "둘째 질문", "session_id": sid})

    set_demo_mode(monkeypatch, "replay")
    fake_claude()  # 재생 중 API를 부르면 IndexError
    sid2 = _sid(sse(client, "/api/agent/run", {"message": "첫 질문"}))
    events = sse(client, "/api/agent/run", {"message": "둘째 질문", "session_id": sid2})
    assert "".join(e["delta"] for e in events if e["type"] == "text") == "둘째 답"
