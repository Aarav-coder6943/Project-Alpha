def _export_payload(name="Imp"):
    return {
        "version": "1",
        "project": {"name": name, "description": "", "color": "#7c6cf0"},
        "nodes": [
            {"id": "a1", "title": "A", "node_type": "Task", "status": "todo", "description": "", "x": 0, "y": 0, "meta": {}, "parent_id": None},
            {"id": "a2", "title": "B", "node_type": "Task", "status": "todo", "description": "", "x": 0, "y": 0, "meta": {}, "parent_id": None},
        ],
        "edges": [{"id": "e1", "source_id": "a1", "target_id": "a2", "relation": "depends_on", "label": ""}],
        "memories": [],
        "messages": [],
    }


def test_export_import_roundtrip(client, project):
    client.post("/api/nodes", json={"project_id": project.id, "title": "Hello"})
    ex = client.get(f"/api/projects/{project.id}/export")
    assert ex.status_code == 200
    data = ex.json()
    assert "nodes" in data
    imp = client.post("/api/projects/import", json=data)
    assert imp.status_code == 200
    assert imp.json()["node_count"] == len(data["nodes"])


def test_import_validates_status(client):
    bad = _export_payload()
    bad["nodes"][0]["status"] = "bogus"
    r = client.post("/api/projects/import", json=bad)
    assert r.status_code == 400


def test_import_missing_id_rejected(client):
    bad = _export_payload()
    bad["nodes"][0].pop("id")
    r = client.post("/api/projects/import", json=bad)
    assert r.status_code == 400


def test_export_missing_project(client):
    assert client.get("/api/projects/nope/export").status_code == 404
