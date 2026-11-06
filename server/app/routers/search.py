from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app import models, schemas
from app.database import get_db

router = APIRouter()


@router.get("", response_model=schemas.SearchResponse)
def global_search(q: str = Query(..., min_length=1), db: Session = Depends(get_db)):
    """Fast full-text search across projects, nodes, tasks, memories,
    conversations, and file attachments using SQL ILIKE (no semantic search)."""
    term = q.strip()
    like = f"%{term}%"
    limit = 12

    # --- Projects (name + description) ---
    projects = (
        db.query(models.Project)
        .filter(or_(models.Project.name.ilike(like), models.Project.description.ilike(like)))
        .order_by(models.Project.updated_at.desc())
        .limit(limit)
        .all()
    )

    # --- Nodes: all types (title + description + meta notes) ---
    all_nodes = (
        db.query(models.Node)
        .filter(or_(
            models.Node.title.ilike(like),
            models.Node.description.ilike(like),
        ))
        .order_by(models.Node.updated_at.desc())
        .limit(limit)
        .all()
    )

    tasks = [n for n in all_nodes if n.node_type == "Task"]
    other_nodes = [n for n in all_nodes if n.node_type != "Task"]

    # --- Memories (content) ---
    memories = (
        db.query(models.Memory)
        .filter(models.Memory.content.ilike(like))
        .order_by(models.Memory.created_at.desc())
        .limit(limit)
        .all()
    )

    # --- Conversations (chat message content) ---
    messages = (
        db.query(models.ChatMessage)
        .filter(models.ChatMessage.content.ilike(like))
        .order_by(models.ChatMessage.created_at.desc())
        .limit(limit)
        .all()
    )

    # --- File attachments (filename + mime_type) ---
    attachments = (
        db.query(models.Attachment)
        .filter(models.Attachment.filename.ilike(like))
        .order_by(models.Attachment.created_at.desc())
        .limit(limit)
        .all()
    )

    return {
        "projects": [_project_summary(p, db) for p in projects],
        "nodes": [models.NodeSerializer.dump(n) for n in other_nodes],
        "tasks": [models.NodeSerializer.dump(n) for n in tasks],
        "memories": [models.NodeSerializer.memory(m) for m in memories],
        "messages": [models.NodeSerializer.chat(m) for m in messages],
        "attachments": [models.NodeSerializer.attachment(a) for a in attachments],
    }


def _project_summary(p: models.Project, db: Session) -> dict:
    nodes = db.query(models.Node).filter(models.Node.project_id == p.id).all()
    done = sum(1 for n in nodes if n.status == "done")
    return {
        "id": p.id,
        "name": p.name,
        "description": p.description,
        "color": p.color,
        "created_at": p.created_at.isoformat() if p.created_at else None,
        "updated_at": p.updated_at.isoformat() if p.updated_at else None,
        "node_count": len(nodes),
        "done_count": done,
        "progress": round(done / len(nodes), 2) if nodes else 0.0,
    }
