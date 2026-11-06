import logging

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app import models, schemas
from app.database import get_db
from app.services.ai_service import suggest_improvements, get_next_best_action
from app.services import graph as graph_svc

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/{project_id}/dashboard", response_model=schemas.DashboardOut)
def dashboard(project_id: str, db: Session = Depends(get_db)):
    if not db.get(models.Project, project_id):
        raise HTTPException(404, "Project not found")

    nodes = db.query(models.Node).filter(models.Node.project_id == project_id).all()
    total = len(nodes)
    blocked_ids = graph_svc.blocked_node_ids(db, project_id)  # bulk, no N+1
    done = [n for n in nodes if n.status == "done"]
    blocked = [n for n in nodes if n.id in blocked_ids]
    in_progress = [n for n in nodes if n.status == "in_progress"]
    goals = [n for n in nodes if n.node_type == "Goal" and n.status != "done"]
    milestones = [n for n in nodes if n.node_type in ("Milestone",) and n.status != "done"]
    ready = [n for n in nodes if n.status == "todo" and n.id not in blocked_ids]
    ready.sort(key=lambda n: (n.meta or {}).get("time_hours", 999))

    upcoming_raw = ready + in_progress
    upcoming_raw.sort(key=lambda n: n.updated_at or n.created_at, reverse=True)

    decision_nodes = [n for n in nodes if n.node_type == "Decision" and n.status == "done"]
    decision_nodes.sort(key=lambda n: n.updated_at or n.created_at, reverse=True)

    decision_memories = (
        db.query(models.Memory)
        .filter(
            models.Memory.project_id == project_id,
            models.Memory.kind == "decision",
        )
        .order_by(models.Memory.created_at.desc())
        .limit(5)
        .all()
    )
    decisions = (
        [models.NodeSerializer.dump(n) for n in decision_nodes[:5]]
        + [models.NodeSerializer.memory(m) for m in decision_memories[:5]]
    )

    by_type: dict[str, int] = {}
    for n in nodes:
        by_type[n.node_type] = by_type.get(n.node_type, 0) + 1

    recent = sorted(done, key=lambda n: n.updated_at or n.created_at, reverse=True)[:5]

    next_action = None
    if ready:
        next_action = models.NodeSerializer.dump(ready[0], "todo")

    try:
        suggestions = suggest_improvements(db, project_id)
    except Exception:
        logger.warning("suggest_improvements failed — using fallback", exc_info=True)
        suggestions = ["Configure an AI provider (Groq, Gemini, OpenRouter, Ollama, or custom) for smarter suggestions."]

    return {
        "project_id": project_id,
        "progress": round(len(done) / total, graph_svc.PROGRESS_DECIMALS) if total else 0.0,
        "total": total,
        "done": len(done),
        "goals": [models.NodeSerializer.dump(n) for n in goals],
        "blocked": [models.NodeSerializer.dump(n, "blocked") for n in blocked],
        "ready": [models.NodeSerializer.dump(n, "todo") for n in ready[:10]],
        "in_progress": [models.NodeSerializer.dump(n) for n in in_progress],
        "upcoming": [models.NodeSerializer.dump(n, "blocked" if n.id in blocked_ids else n.status) for n in upcoming_raw[:8]],
        "milestones": [models.NodeSerializer.dump(n) for n in milestones],
        "decisions": decisions,
        "by_type": by_type,
        "suggestions": suggestions,
        "next_action": next_action,
        "recent_completed": [
            {
                "id": n.id, "title": n.title, "node_type": n.node_type,
                "updated_at": (n.updated_at or n.created_at).isoformat()
                if (n.updated_at or n.created_at) else None,
            }
            for n in recent
        ],
    }


@router.get("/{project_id}/next-action")
def next_action(project_id: str, db: Session = Depends(get_db)):
    if not db.get(models.Project, project_id):
        raise HTTPException(404, "Project not found")
    return get_next_best_action(db, project_id)
