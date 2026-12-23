"""개인 AI 에이전트용 공개 문서: 공고 조회만 공개하고 사용자별 API는 드러내지 않는다."""


def test_discovery_points_to_public_api_only(client):
    doc = client.get("/.well-known/poppy.json").json()
    assert doc["protocol_version"] == "1.0" and "auth" not in doc
    assert doc["organization"]["domain"] == "testserver"
    [api] = doc["apis"]
    assert api["url"].startswith("https://testserver/")

    spec = client.get(api["url"].removeprefix("https://testserver")).json()
    assert list(spec["paths"]) == ["/api/postings"] and list(spec["paths"]["/api/postings"]) == ["get"]
    assert spec["servers"] == [{"url": "https://testserver"}]
    assert "Spec" not in spec["components"]["schemas"]
