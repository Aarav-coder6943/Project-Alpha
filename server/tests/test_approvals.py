def test_approvals_list_empty_ok(client):
    r = client.get("/api/approvals")
    assert r.status_code == 200
    assert isinstance(r.json(), list)


def test_approval_missing_404(client):
    r = client.get("/api/approvals/nope")
    assert r.status_code == 404


def test_approve_missing_404(client):
    r = client.post("/api/approvals/nope/approve")
    assert r.status_code in (404, 400)


def test_reject_missing_404(client):
    r = client.post("/api/approvals/nope/reject")
    assert r.status_code in (404, 400)
