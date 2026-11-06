from fastapi.testclient import TestClient


def test_health_minimal(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    data = r.json()
    assert data["status"] == "ok"
    assert "provider" not in data
    assert "model" not in data


def test_health_no_leak(client):
    r = client.get("/api/health")
    body = r.text.lower()
    assert "api_key" not in body
    assert "rotation" not in body


def test_projects_open_in_local_mode(client):
    # No API_TOKEN configured -> open local mode (zero-config preserved)
    r = client.get("/api/projects")
    assert r.status_code == 200
    assert isinstance(r.json(), list)


def test_unauthorized_when_token_set(monkeypatch):
    from app.config import get_settings
    get_settings.cache_clear()
    monkeypatch.setenv("API_TOKEN", "test-token-123")
    get_settings.cache_clear()
    from app.main import app
    with TestClient(app) as c:
        r = c.get("/api/projects")
        assert r.status_code == 401
        r2 = c.get("/api/projects", headers={"Authorization": "Bearer test-token-123"})
        assert r2.status_code == 200
        r3 = c.get("/api/settings/providers")
        assert r3.status_code == 401
        rh = c.get("/api/health")
        assert rh.status_code == 200
    get_settings.cache_clear()


def test_cors_rejects_wildcard():
    import pathlib
    main = pathlib.Path("app/main.py").read_text()
    assert 'allow_origins=["*"]' not in main
    assert "127.0.0.1" in main
