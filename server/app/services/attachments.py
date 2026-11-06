"""Read attachment content from disk and format it for AI context.

Security (WP2): .env / secrets are NEVER ingested into AI context.
Only text allowlist extensions are read; binary gets metadata-only.
"""
import logging
from pathlib import Path

from sqlalchemy.orm import Session

from app import models

logger = logging.getLogger(__name__)

UPLOAD_DIR = Path(__file__).resolve().parent.parent.parent / "uploads"

TEXT_EXTENSIONS = {
    ".txt", ".md", ".markdown", ".csv", ".tsv", ".json", ".xml",
    ".css", ".js", ".ts", ".tsx", ".jsx", ".py",
    ".rb", ".go", ".rs", ".java", ".c", ".cpp", ".h", ".hpp",
    ".sh", ".bash", ".yaml", ".yml", ".toml", ".ini", ".cfg",
    ".sql", ".r", ".swift", ".kt", ".scala", ".lua", ".php",
    ".cmake",
}

DENY_EXTS = {".env", ".pem", ".key"}
DENY_NAMES = {"credentials.json", ".env", "id_rsa", "id_ed25519"}

MAX_CONTENT_CHARS = 3000


def is_denied(filename: str) -> bool:
    name = Path(filename or "").name.lower()
    ext = Path(filename or "").suffix.lower()
    return ext in DENY_EXTS or name in DENY_NAMES or name.startswith(".env")


def _read_text_file(path: Path) -> str:
    try:
        raw = path.read_bytes()
        try:
            text = raw.decode("utf-8")
        except UnicodeDecodeError:
            text = raw.decode("latin-1")
        if len(text) > MAX_CONTENT_CHARS:
            return text[:MAX_CONTENT_CHARS] + f"\n… [{len(text) - MAX_CONTENT_CHARS} more chars]"
        return text
    except Exception:
        logger.warning("Failed reading attachment %s", path.name)
        return "[Could not read file]"


def get_attachment_contents(db: Session, node_id: str) -> list[dict]:
    atts = (
        db.query(models.Attachment)
        .filter(models.Attachment.node_id == node_id)
        .order_by(models.Attachment.created_at)
        .all()
    )
    results = []
    for att in atts:
        entry: dict = {
            "id": att.id,
            "filename": att.filename,
            "kind": att.kind,
            "mime_type": att.mime_type,
            "size_bytes": att.size_bytes,
            "content": None,
            "url": att.url,
        }
        if att.kind == "link":
            entry["content"] = f"[Link: {att.url}]"
        elif att.stored_name:
            if is_denied(att.filename):
                entry["content"] = f"[File not available: {att.filename} (sensitive file type — excluded from AI context)]"
            else:
                fpath = UPLOAD_DIR / att.node_id / att.stored_name
                ext = Path(att.filename).suffix.lower()
                if att.kind == "text" or ext in TEXT_EXTENSIONS:
                    entry["content"] = _read_text_file(fpath)
                elif att.kind == "image":
                    entry["content"] = f"[Image: {att.filename} ({att.mime_type}, {_human_size(att.size_bytes)})]"
                elif att.kind == "pdf":
                    entry["content"] = f"[PDF document: {att.filename} ({_human_size(att.size_bytes)}) — content extraction not yet available]"
                else:
                    entry["content"] = f"[Binary file: {att.filename} ({att.mime_type}, {_human_size(att.size_bytes)})]"
        results.append(entry)
    return results


def format_attachments_for_context(db: Session, node_id: str, max_files: int = 4) -> str:
    atts = get_attachment_contents(db, node_id)
    if not atts:
        return ""
    lines = ["ATTACHED DOCUMENTS (source files for this card):"]
    shown = 0
    for att in atts:
        if shown >= max_files:
            remaining = len(atts) - shown
            lines.append(f"… and {remaining} more attachment(s) not shown")
            break
        content = att.get("content")
        if not content:
            continue
        lines.append(f"--- [Source: {att['filename']}] ---")
        lines.append(content)
        shown += 1
    if shown == 0:
        return ""
    lines.append("")
    lines.append(
        "CITATION RULES:\n"
        "- When you use information from an attached file above, cite it as: [Source: filename]\n"
        "- Never fabricate or invent citations — only reference files actually listed above.\n"
        "- If the user asks about information that is NOT in any attached file or the context, "
        "say explicitly: \"Source information unavailable — this is not in any attached document.\"\n"
        "- Do not hallucinate file contents. If a file is listed but its content says "
        "'[Binary file]' or '[PDF document]', acknowledge that you can see the file exists "
        "but cannot read its contents."
    )
    return "\n".join(lines)


def _human_size(n: int) -> str:
    for unit in ("B", "KB", "MB", "GB"):
        if n < 1024:
            return f"{n:.1f} {unit}"
        n /= 1024
    return f"{n:.1f} TB"
