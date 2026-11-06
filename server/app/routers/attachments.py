import logging
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import Attachment, Node, NodeSerializer
from app.security import require_auth_for_download
from app.services.attachments import DENY_EXTS, is_denied

logger = logging.getLogger(__name__)
router = APIRouter()

UPLOAD_DIR = Path(__file__).resolve().parent.parent.parent / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)

IMAGE_TYPES = {"image/jpeg", "image/png", "image/gif", "image/webp", "image/bmp", "image/tiff"}
PDF_TYPES = {"application/pdf"}
TEXT_TYPES = {
    "text/plain", "text/markdown", "text/csv", "text/css",
    "text/javascript", "text/xml", "text/tab-separated-values",
}

# Magic-byte sniffing (never trust client-mime alone)
_MAGIC = {
    b"\x89PNG": "image/png",
    b"\xff\xd8\xff": "image/jpeg",
    b"GIF8": "image/gif",
    b"%PDF": "application/pdf",
    b"RIFF": "image/webp",
}


def _sniff(data: bytes) -> str | None:
    for magic, mime in _MAGIC.items():
        if data.startswith(magic):
            return mime
    return None


def _classify(mime: str) -> str:
    if mime in IMAGE_TYPES:
        return "image"
    if mime in PDF_TYPES:
        return "pdf"
    if mime in TEXT_TYPES or mime.startswith("text/"):
        return "text"
    return "file"


def _human_size(n: int) -> str:
    for unit in ("B", "KB", "MB", "GB"):
        if n < 1024:
            return f"{n:.1f} {unit}"
        n /= 1024
    return f"{n:.1f} TB"


@router.post("/nodes/{node_id}/attachments")
async def upload_attachment(
    node_id: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    node = db.query(Node).filter(Node.id == node_id).first()
    if not node:
        raise HTTPException(404, "Node not found")

    raw_name = file.filename or "file"
    safe_name = Path(raw_name).name  # strip path traversal
    if is_denied(safe_name):
        logger.info("Rejected denied attachment upload: %s", safe_name)
        raise HTTPException(400, f"File type '{Path(safe_name).suffix}' is not allowed")

    max_bytes = get_settings().max_upload_mb * 1024 * 1024
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await file.read(1024 * 1024)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            logger.info("Rejected oversize upload node=%s size>%s", node_id, max_bytes)
            raise HTTPException(413, f"File too large (max {_human_size(max_bytes)})")
        chunks.append(chunk)
    content = b"".join(chunks)

    ext = Path(safe_name).suffix.lower()
    stored_name = f"{uuid.uuid4().hex}{ext}"
    node_dir = UPLOAD_DIR / node_id
    node_dir.mkdir(exist_ok=True, parents=True)
    (node_dir / stored_name).write_bytes(content)

    client_mime = file.content_type or "application/octet-stream"
    sniffed = _sniff(content)
    if sniffed:
        mime = sniffed
    else:
        mime = client_mime
    # SVG is always file/download-only regardless of sniffing
    if ext == ".svg" or client_mime == "image/svg+xml":
        kind = "file"
        mime = "application/octet-stream"
    else:
        kind = _classify(mime)

    att = Attachment(
        node_id=node_id,
        project_id=node.project_id,
        filename=safe_name,
        stored_name=stored_name,
        mime_type=mime,
        size_bytes=len(content),
        kind=kind,
    )
    db.add(att)
    db.commit()
    db.refresh(att)

    meta = dict(node.meta or {})
    if kind == "image":
        imgs = meta.get("images") or []
        imgs.append(f"/api/attachments/{att.id}/raw")
        meta["images"] = imgs
    elif kind == "pdf":
        files = meta.get("files") or []
        files.append(safe_name)
        meta["files"] = files
    elif kind == "text":
        files = meta.get("files") or []
        files.append(safe_name)
        meta["files"] = files
    else:
        files = meta.get("files") or []
        files.append(safe_name)
        meta["files"] = files
    db.query(Node).filter(Node.id == node_id).update({"meta": meta})
    db.commit()

    return NodeSerializer.attachment(att)


@router.post("/links")
async def add_link_attachment(body: dict, db: Session = Depends(get_db)):
    node_id = body.get("node_id", "")
    project_id = body.get("project_id", "")
    url = body.get("url", "").strip()
    title = body.get("title", "").strip()

    if not node_id or not url:
        raise HTTPException(400, "node_id and url are required")

    node = db.query(Node).filter(Node.id == node_id).first()
    if not node:
        raise HTTPException(404, "Node not found")

    att = Attachment(
        node_id=node_id,
        project_id=project_id or node.project_id,
        filename=title or url,
        stored_name="",
        mime_type="text/uri-list",
        size_bytes=0,
        kind="link",
        url=url,
    )
    db.add(att)
    db.commit()
    db.refresh(att)

    meta = dict(node.meta or {})
    links = meta.get("links") or []
    if url not in links:
        links.append(url)
    meta["links"] = links
    db.query(Node).filter(Node.id == node_id).update({"meta": meta})
    db.commit()

    return NodeSerializer.attachment(att)


@router.get("/nodes/{node_id}/attachments")
def list_attachments(node_id: str, db: Session = Depends(get_db)):
    rows = (
        db.query(Attachment)
        .filter(Attachment.node_id == node_id)
        .order_by(Attachment.created_at.desc())
        .all()
    )
    return [NodeSerializer.attachment(r) for r in rows]


@router.get("/{att_id}/raw")
def download_attachment(att_id: str, token: str | None = Query(default=None), db: Session = Depends(get_db)):
    require_auth_for_download(token)
    att = db.query(Attachment).filter(Attachment.id == att_id).first()
    if not att:
        raise HTTPException(404, "Attachment not found")

    if att.kind == "link" and att.url:
        from fastapi.responses import RedirectResponse
        return RedirectResponse(url=att.url)

    fpath = UPLOAD_DIR / att.node_id / att.stored_name
    # prevent path traversal outside UPLOAD_DIR
    if UPLOAD_DIR.resolve() not in fpath.resolve().parents and fpath.resolve() != UPLOAD_DIR.resolve():
        raise HTTPException(400, "Invalid attachment path")
    if not fpath.exists():
        raise HTTPException(404, "File not found on disk")

    ext = Path(att.filename).suffix.lower()
    dangerous = ext in {".svg", ".html", ".htm"} or att.mime_type in {"image/svg+xml", "text/html"}
    if dangerous:
        return FileResponse(
            path=str(fpath),
            media_type="application/octet-stream",
            filename=att.filename,
            headers={
                "Content-Disposition": f'attachment; filename="{att.filename}"',
                "X-Content-Type-Options": "nosniff",
                "Content-Security-Policy": "default-src 'none'; sandbox",
            },
        )
    return FileResponse(
        path=str(fpath),
        media_type=att.mime_type,
        filename=att.filename,
        headers={"X-Content-Type-Options": "nosniff"},
    )


@router.delete("/{att_id}")
def delete_attachment(att_id: str, db: Session = Depends(get_db)):
    att = db.query(Attachment).filter(Attachment.id == att_id).first()
    if not att:
        raise HTTPException(404, "Attachment not found")

    if att.stored_name:
        fpath = UPLOAD_DIR / att.node_id / att.stored_name
        if fpath.exists():
            fpath.unlink()

    node = db.query(Node).filter(Node.id == att.node_id).first()
    if node:
        meta = dict(node.meta or {})
        if att.kind == "image":
            meta["images"] = [u for u in (meta.get("images") or []) if f"/api/attachments/{att_id}/raw" not in u]
        elif att.kind == "link":
            meta["links"] = [u for u in (meta.get("links") or []) if u != att.url]
        else:
            meta["files"] = [f for f in (meta.get("files") or []) if f != att.filename]
        db.query(Node).filter(Node.id == att.node_id).update({"meta": meta})

    db.delete(att)
    db.commit()
    return {"ok": True}
