"""공용 픽스처: 가짜 Claude / OpenAI 클라이언트, 데모 캐시 격리, SSE 파서."""

import json
from types import SimpleNamespace as NS
from typing import Annotated

import pytest
from fastapi import Header
from fastapi.testclient import TestClient

import app.agent.loop as loop
from app.auth import current_user
from app.config import get_settings
from app.llm import usage
from app.main import app


@pytest.fixture(autouse=True)
def isolated_settings(monkeypatch, tmp_path):
    """테스트마다 데모 캐시를 임시 폴더로 격리하고 세션을 비운다. 기본 제공사는 anthropic (fake_openai가 바꿈)."""
    monkeypatch.setenv("LLM_PROVIDER", "anthropic")
    monkeypatch.setenv("DEMO_MODE", "off")
    monkeypatch.setenv("DEMO_CACHE_DIR", str(tmp_path / "cache"))
    get_settings.cache_clear()
    loop.SESSIONS.clear()
    yield
    get_settings.cache_clear()
    loop.SESSIONS.clear()


@pytest.fixture(autouse=True)
def usages(monkeypatch) -> list[usage.Usage]:
    """개발자의 .env가 실제 DB를 가리켜도 테스트가 사용량을 저장하지 않게 하고, 저장하려던 값을 모은다."""
    saved: list[usage.Usage] = []
    monkeypatch.setattr(usage, "_save", saved.append)
    return saved


@pytest.fixture(autouse=True)
def login(monkeypatch):
    """로그인은 test_auth.py에서만 확인하고, 다른 테스트는 X-User-Id 헤더의 사용자로 로그인한 것으로 본다."""
    def user(x_user_id: Annotated[str, Header()] = "00000000-0000-4000-8000-00000000000a") -> str:
        return x_user_id
    monkeypatch.setitem(app.dependency_overrides, current_user, user)


def set_demo_mode(monkeypatch, mode: str):
    monkeypatch.setenv("DEMO_MODE", mode)
    get_settings.cache_clear()


def text(t: str):
    return NS(type="text", text=t)


def tool_use(id: str, name: str, input: dict):
    return NS(type="tool_use", id=id, name=name, input=input)


def turn(*blocks, stop_reason: str | None = None, fail_json: bool = False):
    """Claude 응답 1턴. stop_reason을 생략하면 tool_use 유무로 정한다.
    fail_json=True 면 텍스트를 흘려보낸 뒤 SDK가 도구 입력 JSON을 못 읽은 상황(ValueError)을 흉내 낸다."""
    if stop_reason is None:
        stop_reason = "tool_use" if any(b.type == "tool_use" for b in blocks) else "end_turn"
    return NS(stop_reason=stop_reason, content=list(blocks), fail_json=fail_json)


class FakeClaude:
    """client.beta.messages.stream(...) 만 흉내 내는 가짜 클라이언트."""

    def __init__(self, turns):
        self.turns = list(turns)
        self.calls: list[dict] = []
        self.beta = NS(messages=NS(stream=self._stream))

    def _stream(self, **kwargs):
        # messages는 루프가 계속 덧붙이므로 호출 시점 스냅샷을 남긴다
        self.calls.append({**kwargs, "messages": list(kwargs["messages"])})
        return _FakeStream(self.turns.pop(0))


class _FakeStream:
    def __init__(self, message):
        self.message = message

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    def __aiter__(self):
        async def gen():
            for b in self.message.content:
                if b.type == "text":
                    yield NS(type="text", text=b.text)
            if self.message.fail_json:
                raise ValueError("Unable to parse tool parameter JSON")
        return gen()

    async def get_final_message(self):
        return self.message


@pytest.fixture
def fake_claude(monkeypatch):
    def install(*turns):
        fake = FakeClaude(turns)
        monkeypatch.setattr(loop, "get_client", lambda: fake)
        return fake
    return install


# ---------- OpenAI (Responses API) ----------

def o_text(t: str):
    return NS(type="message", content=[NS(type="output_text", text=t)],
              to_dict=lambda **_: {"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": t}]})


def o_refusal():
    return NS(type="message", content=[NS(type="refusal", refusal="거절")], to_dict=lambda **_: {"type": "message"})


def o_call(call_id: str, name: str, arguments: dict | str):
    args = arguments if isinstance(arguments, str) else json.dumps(arguments, ensure_ascii=False)
    return NS(type="function_call", call_id=call_id, name=name, arguments=args,
              to_dict=lambda **_: {"type": "function_call", "call_id": call_id, "name": name, "arguments": args})


def o_response(*output, status: str = "completed", reason: str | None = None):
    return NS(status=status, error=None, output=list(output),
              incomplete_details=NS(reason=reason) if reason else None)


class FakeOpenAI:
    """client.responses.create(stream=True) 만 흉내 내는 가짜 클라이언트."""

    def __init__(self, responses):
        self.responses_queue = list(responses)
        self.calls: list[dict] = []
        self.responses = NS(create=self._create)

    async def _create(self, **kwargs):
        self.calls.append({**kwargs, "input": list(kwargs["input"])})
        response = self.responses_queue.pop(0)

        async def events():
            for o in response.output:
                if o.type == "message":
                    for c in o.content:
                        if c.type == "output_text":
                            yield NS(type="response.output_text.delta", delta=c.text)
            done = {"completed": "response.completed", "incomplete": "response.incomplete"}
            yield NS(type=done.get(response.status, "response.failed"), response=response)
        return events()


@pytest.fixture
def fake_openai(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "openai")
    get_settings.cache_clear()

    def install(*responses):
        fake = FakeOpenAI(responses)
        monkeypatch.setattr(loop, "get_openai_client", lambda: fake)
        return fake
    return install


@pytest.fixture
def client():
    from app.main import app
    return TestClient(app)


def sse(client: TestClient, path: str, body: dict) -> list[dict]:
    """SSE 응답을 이벤트 dict 리스트로 모은다."""
    events = []
    with client.stream("POST", path, json=body) as r:
        assert r.status_code == 200
        for line in r.iter_lines():
            if line.startswith("data:"):
                events.append(json.loads(line[5:]))
    return events


def types(events: list[dict]) -> list[str]:
    return [e["type"] for e in events]
