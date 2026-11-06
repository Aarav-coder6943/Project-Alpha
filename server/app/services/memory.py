import re

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app import models

# Durable project-memory categories (PROMPT 19). Only these — plus the legacy
# generic kinds — may be written to Memory.kind.
MEMORY_KINDS: set[str] = {
    "note", "fact", "preference", "decision", "learning",
    "technology", "budget", "requirement", "constraint",
    "rejected_alternative", "discovery",
}

# Project memory is distilled from conversations — never stored verbatim.
MAX_EXTRACT_MEMORIES = 5

MEMORY_EXTRACT_SCHEMA = {
    "type": "object",
    "title": "ProjectMemories",
    "properties": {
        "memories": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "kind": {"type": "string", "enum": sorted(MEMORY_KINDS)},
                    "content": {"type": "string"},
                },
                "required": ["kind", "content"],
            },
        }
    },
    "required": ["memories"],
}

EXTRACT_RULES = (
    "You are the memory keeper of Project Alpha, an AI project OS.\n"
    "Read the conversation and extract ONLY information worth remembering "
    "permanently for this project — the durable facts the rest of the project "
    "must not lose. Ignore greetings, small talk, and routine chatter.\n"
    "Choose the best kind for each memory:\n"
    "- technology: a technology, tool, framework, or hardware chosen for the project\n"
    "- budget: a budget figure or financial limit\n"
    "- requirement: a must-have, spec, or feature the project needs\n"
    "- constraint: a hard constraint (time, cost, compatibility, environment, regulation)\n"
    "- decision: a decision that was made, with the reasoning\n"
    "- rejected_alternative: an option considered and rejected, with the reason\n"
    "- discovery: an important fact or learning that changes how the project proceeds\n"
    "- preference: a durable preference about how work is done\n"
    "- fact: any other hard fact worth keeping\n"
    "RULES:\n"
    "- Only return items that are genuinely important and durable. Trivial or vague "
    "statements must be omitted.\n"
    "- Write each memory as ONE concrete, self-contained sentence.\n"
    "- Do not repeat anything already in EXISTING PROJECT MEMORY.\n"
    "- If nothing durable was said, return {\"memories\": []}."
)


def upsert_embedding(db: Session, mem: models.Memory) -> None:
    from app.llm.factory import get_provider
    try:
        vec = get_provider().embed((mem.content or "")[:3000])
        import numpy as np
        mem.embedding = np.asarray(vec, dtype="float32").tobytes()
    except Exception:
        # Embedding is a nice-to-have; memory still stores fine without a vector
        # (text-overlap search still works). Never let this take the request down.
        mem.embedding = None
    db.add(mem)
    db.commit()


def add_memory(db: Session, scope: str, content: str, project_id: str | None = None,
               node_id: str | None = None, kind: str = "note") -> models.Memory:
    mem = models.Memory(scope=scope, project_id=project_id, node_id=node_id, kind=kind, content=content)
    db.add(mem)
    db.flush()
    upsert_embedding(db, mem)
    db.commit()
    db.refresh(mem)
    return mem


def _cosine(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    import math
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a)) or 1.0
    nb = math.sqrt(sum(x * x for x in b)) or 1.0
    return dot / (na * nb)


def search_memories(db: Session, query: str, project_id: str | None = None,
                    node_id: str | None = None, top_k: int = 5) -> list[models.Memory]:
    from app.llm.factory import get_provider
    try:
        import numpy as np
        qvec = np.frombuffer(
            np.asarray(get_provider().embed(query), dtype="float32").tobytes(), dtype="float32"
        )
    except Exception:
        qvec = None

    stmt = select(models.Memory)
    if project_id:
        stmt = stmt.where(or_(models.Memory.scope == "global", models.Memory.project_id == project_id))
    else:
        stmt = stmt.where(models.Memory.scope == "global")
    if node_id:
        stmt = stmt.where(or_(models.Memory.node_id == node_id, models.Memory.scope == "project"))

    rows = db.execute(stmt).all()
    scored = []
    for (m,) in rows:
        score = 0.0
        if m.embedding:
            try:
                dbvec = numpy_to_f32(m.embedding)
                score = _cosine(qvec.tolist(), dbvec.tolist())
            except Exception:
                score = 0.0
        # text overlap fallback scoring
        overlap = sum(w.lower() in (m.content or "").lower() for w in query.split()[:6])
        score = max(score, overlap * 0.01)
        # scope boost
        if m.node_id == node_id:
            score += 0.5
        if m.scope == "global":
            score += 0.05
        if score > 0.0 or overlap > 0:
            scored.append((score, m))

    scored.sort(key=lambda t: t[0], reverse=True)
    return [m for _, m in scored[:top_k]]


def numpy_to_f32(blob: bytes):
    import numpy as np
    return np.frombuffer(blob, dtype="float32")


# ---------------------------------------------------------------- distillation

def _tokens(text: str) -> set[str]:
    return set(re.findall(r"[a-z0-9]{2,}", (text or "").lower()))


def _token_overlap(a: str, b: str) -> float:
    """Overlap ratio of meaningful words between two pieces of text."""
    ta, tb = _tokens(a), _tokens(b)
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / min(len(ta), len(tb))


def _duplicates(db: Session, content: str, project_id: str | None) -> bool:
    """True when `content` is already covered by an existing project/global memory
    (token overlap or embedding similarity). Keeps durable memory deduped."""
    from app.llm.factory import get_provider
    try:
        import numpy as np
        qvec = np.asarray(get_provider().embed((content or "")[:3000]), dtype="float32")
    except Exception:
        qvec = None

    existing = db.query(models.Memory).filter(
        or_(models.Memory.scope == "global", models.Memory.project_id == project_id)
    ).all()
    for m in existing:
        if _token_overlap(content, m.content or "") >= 0.7:
            return True
        if qvec is not None and m.embedding:
            try:
                if _cosine(qvec.tolist(), numpy_to_f32(m.embedding).tolist()) > 0.86:
                    return True
            except Exception:
                pass
    return False


def extract_turn_memories(db: Session, project_id: str | None, node_id: str | None,
                          user_text: str, reply_text: str) -> list[models.Memory]:
    """Distill a conversation turn into durable project memory.

    Only important information survives: the model returns candidates already
    filtered for importance, each is validated against MEMORY_KINDS, and anything
    already known (semantically or by overlap) is skipped. Whole conversations
    are never stored — only the distilled decisions/facts."""
    from app.llm.factory import get_provider

    if not project_id:
        return []

    existing = db.query(models.Memory).filter(
        or_(models.Memory.scope == "global", models.Memory.project_id == project_id)
    ).order_by(models.Memory.created_at.desc()).all()
    existing_lines = "\n".join(f"- ({m.kind}) {m.content[:200]}" for m in existing[:30])

    prompt = (
        f"{EXTRACT_RULES}\n\n"
        f"EXISTING PROJECT MEMORY:\n{existing_lines or '- none'}\n\n"
        f"CONVERSATION:\nUSER: {(user_text or '')[:1500]}\nASSISTANT: {(reply_text or '')[:2500]}\n\n"
        "Return strict JSON."
    )
    try:
        result = get_provider().complete_json(prompt, MEMORY_EXTRACT_SCHEMA)
    except Exception:
        return []

    raw = result.get("memories") if isinstance(result, dict) else None
    if not isinstance(raw, list):
        return []

    created: list[models.Memory] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        kind = str(item.get("kind") or "").strip()
        content = str(item.get("content") or "").strip()
        if kind not in MEMORY_KINDS or len(content) < 8:
            continue
        content = content[:300]
        if _duplicates(db, content, project_id):
            continue
        created.append(add_memory(db, "project", content, project_id, node_id, kind))
        if len(created) >= MAX_EXTRACT_MEMORIES:
            break
    return created