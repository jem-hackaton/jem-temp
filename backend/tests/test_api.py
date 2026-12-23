def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["ok"] is True


def test_run_rejects_empty_message(client):
    assert client.post("/api/agent/run", json={"message": ""}).status_code == 422


def test_cors_allows_local_frontend(client):
    r = client.options("/api/agent/run", headers={
        "Origin": "http://localhost:3000",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
    })
    assert r.headers["access-control-allow-origin"] == "http://localhost:3000"


def test_reset_clears_sessions(client):
    import app.agent.loop as loop
    loop.SESSIONS["x"] = object()
    assert client.post("/api/reset").json() == {"ok": True}
    assert loop.SESSIONS == {}
