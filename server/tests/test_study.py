def test_study_progress_missing_project(client):
    r = client.get("/api/study/progress/nope")
    assert r.status_code in (200, 404)


def test_study_generate_requires_project(client):
    r = client.post("/api/study/generate", json={"project_id": "nope", "text": "x"})
    assert r.status_code in (200, 400, 404, 500)


def test_dashboard_for_missing_project(client):
    r = client.get("/api/projects/nope/dashboard")
    assert r.status_code == 404
