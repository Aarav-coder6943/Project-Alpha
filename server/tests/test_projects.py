from app.services.graph import PROGRESS_DECIMALS


def test_create_and_get_project(client):
    r = client.post("/api/projects", json={"name": "P1", "description": "d"})
    assert r.status_code == 200
    pid = r.json()["id"]
    g = client.get(f"/api/projects/{pid}")
    assert g.status_code == 200
    assert g.json()["name"] == "P1"


def test_get_missing_project_404(client):
    assert client.get("/api/projects/nope").status_code == 404


def test_progress_consistent(client, project):
    d = client.get(f"/api/projects/{project.id}/dashboard")
    assert d.status_code == 200
    assert isinstance(d.json()["progress"], float)


def test_progress_decimals_constant():
    assert PROGRESS_DECIMALS == 3


def test_delete_stages_approval(client, project):
    r = client.delete(f"/api/projects/{project.id}")
    assert r.status_code == 200
    assert r.json()["ok"] is False
    assert "approval" in r.json()
    # project still exists
    assert client.get(f"/api/projects/{project.id}").status_code == 200


def test_delete_confirmed(client, project):
    r = client.delete(f"/api/projects/{project.id}?confirmed=true")
    assert r.json()["ok"] is True
    assert client.get(f"/api/projects/{project.id}").status_code == 404


def test_delete_missing_404(client):
    assert client.delete("/api/projects/nope?confirmed=true").status_code == 404
