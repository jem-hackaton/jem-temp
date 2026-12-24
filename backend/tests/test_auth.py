"""로그인 토큰 확인. 실제 Supabase처럼 ES256으로 서명한 토큰을 쓰고, 공개 키 조회만 흉내 낸다."""

import json
import time
from types import SimpleNamespace as NS

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
from supabase_auth import SyncGoTrueClient
from supabase_auth.errors import AuthRetryableError

import app.auth as auth
from app.config import get_settings
from app.jobs import routes, store
from app.main import app

USER = "00000000-0000-4000-8000-00000000000a"
KEY, OTHER_KEY = ec.generate_private_key(ec.SECP256R1()), ec.generate_private_key(ec.SECP256R1())


def token(key=KEY, **over):
    claims = {"sub": USER, "aud": "authenticated", "exp": int(time.time()) + 600} | over
    return jwt.encode(claims, key, algorithm="ES256", headers={"kid": "k1"})


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://test.supabase.co")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "secret")
    monkeypatch.setenv("SHARED_USER_ID", "")
    get_settings.cache_clear()
    gotrue = SyncGoTrueClient(url="https://test.supabase.co/auth/v1")
    jwk = json.loads(jwt.algorithms.ECAlgorithm.to_jwk(KEY.public_key())) | {"kid": "k1", "alg": "ES256"}
    monkeypatch.setattr(gotrue, "_fetch_jwks", lambda kid, jwks: jwk)
    monkeypatch.setattr(auth, "get_db", lambda: NS(auth=gotrue))
    monkeypatch.setattr(routes, "get_store", lambda memory=store.MemoryStore(): memory)
    monkeypatch.delitem(app.dependency_overrides, auth.current_user)
    return TestClient(app)


def get_me(client, value):
    return client.get("/api/me", headers={"Authorization": f"Bearer {value}"})


def test_valid_token(client):
    assert get_me(client, token()).status_code == 200


@pytest.mark.parametrize("bad", [
    "garbage", "a.b.c", token(OTHER_KEY), token(exp=int(time.time()) - 10), token(aud="anon"),
])
def test_bad_tokens_are_rejected(client, bad):
    assert get_me(client, bad).status_code == 401


def test_user_id_header_is_not_trusted(client):
    assert client.get("/api/me", headers={"X-User-Id": USER}).status_code == 401


def test_shared_user_needs_no_login(client, monkeypatch):
    monkeypatch.setenv("SHARED_USER_ID", USER)
    get_settings.cache_clear()
    assert client.get("/api/me").status_code == 200
    assert auth.current_user(None) == USER
    assert get_me(client, "garbage").status_code == 401


def test_every_api_but_postings_needs_login(client):
    for route in routes.router.routes:
        if route.path == "/api/postings":
            continue
        for method in route.methods:
            res = client.request(method, route.path.replace("{number}", "1"), json={})
            assert res.status_code == 401, (method, route.path)


@pytest.mark.parametrize("path", ["/api/agent/run", "/api/agent/approve", "/api/reset"])
def test_agent_needs_login(client, path):
    body = {"message": "안녕", "session_id": "s", "approved": True}
    assert client.post(path, json=body).status_code == 401


def test_auth_server_down_is_503(client, monkeypatch):
    def down(*_):
        raise AuthRetryableError("down", 0)
    monkeypatch.setattr(auth.get_db().auth, "_fetch_jwks", down)
    assert get_me(client, token()).status_code == 503


def test_missing_settings_is_503(client, monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "")
    get_settings.cache_clear()
    assert get_me(client, token()).status_code == 503
