def test_list_providers_masked(client):
    r = client.get("/api/settings/providers")
    assert r.status_code == 200
    data = r.json()
    assert "providers" in data
    names = [p["provider"] for p in data["providers"]]
    for must in ("gemini", "groq", "openrouter", "openai-compatible", "ollama", "mock"):
        assert must in names
    for p in data["providers"]:
        assert "api_key" not in p or p.get("api_key", "") == ""
        assert "masked_key" in p


def test_save_and_masked_get(client):
    secret = "sk-test-secret-123456789"
    s = client.put("/api/settings/providers/groq", json={"api_key": secret, "model": "llama-3.3-70b-versatile"})
    assert s.status_code == 200
    assert secret not in s.text
    g = client.get("/api/settings/providers/groq")
    assert secret not in g.text
    assert g.json()["has_key"] is True
    assert "sk-t" in g.json()["masked_key"]
    # cleanup
    client.delete("/api/settings/providers/groq")


def test_test_mock_ok(client):
    r = client.post("/api/settings/test", json={"provider": "mock"})
    assert r.status_code == 200
    assert r.json()["ok"] is True


def test_test_without_key_fails_cleanly(client):
    client.delete("/api/settings/providers/openrouter")
    r = client.post("/api/settings/test", json={"provider": "openrouter"})
    assert r.json()["ok"] is False


def test_unknown_provider_404(client):
    assert client.get("/api/settings/providers/bogus").status_code == 404


def test_active_provider_roundtrip(client):
    r = client.put("/api/settings/active", json={"active": "mock"})
    assert r.json()["active"] == "mock"
    g = client.get("/api/settings/active")
    assert g.json()["active"] == "mock"

