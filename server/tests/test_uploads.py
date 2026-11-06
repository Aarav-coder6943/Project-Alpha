import io
from app.services.attachments import TEXT_EXTENSIONS, format_attachments_for_context


def test_env_not_in_text_extensions():
    assert ".env" not in TEXT_EXTENSIONS
    assert ".gitignore" not in TEXT_EXTENSIONS


def test_svg_download_headers(client, node):
    svg = b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
    r = client.post(f"/api/attachments/nodes/{node.id}/attachments", files={"file": ("evil.svg", io.BytesIO(svg), "image/svg+xml")})
    assert r.status_code in (200, 201)
    att = r.json()
    assert att["kind"] == "file"
    dl = client.get(f"/api/attachments/{att['id']}/raw")
    assert dl.headers.get("content-disposition", "").startswith("attachment")
    assert dl.headers.get("content-security-policy", "").startswith("default-src 'none'")
    assert dl.headers.get("x-content-type-options") == "nosniff"


def test_env_rejected(client, node):
    r = client.post(f"/api/attachments/nodes/{node.id}/attachments", files={"file": ("data.env", io.BytesIO(b"SECRET=abc123\n"), "text/plain")})
    assert r.status_code == 400
    assert ".env" in r.json()["detail"] or "not allowed" in r.json()["detail"].lower()


def test_txt_allowed(client, node):
    r = client.post(f"/api/attachments/nodes/{node.id}/attachments", files={"file": ("notes.txt", io.BytesIO(b"hello world notes"), "text/plain")})
    assert r.status_code in (200, 201)
    assert r.json()["kind"] == "text"


def test_upload_nonexistent_node_404(client):
    r = client.post("/api/attachments/nodes/does-not-exist/attachments", files={"file": ("x.txt", io.BytesIO(b"hi"), "text/plain")})
    assert r.status_code == 404


def test_context_hides_denied(db_session, node):
    from app.models import Attachment
    from app.services import attachments as svc
    att = Attachment(node_id=node.id, project_id=node.project_id, filename="x.env", stored_name="fake", mime_type="text/plain", size_bytes=10, kind="text")
    db_session.add(att)
    db_session.commit()
    ctx = format_attachments_for_context(db_session, node.id)
    assert "SECRET" not in ctx
    assert "not available" in ctx
