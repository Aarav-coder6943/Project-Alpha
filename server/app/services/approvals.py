"""Approval workflow engine — Preview → Approve → Execute → Result.

Every AI action that changes important project state goes through an
approval. A handler builds a preview of what will change (the AI proposes),
the request is stored as pending, and only an explicit approve runs the
execution. Nothing destructive or state-changing happens silently.
"""

from datetime import datetime

from sqlalchemy.orm import Session

from app import models
from app.agents import get_agent
from app.coding.base import CodingTask, compose_prompt
from app.coding.factory import get_coding_provider
from app.llm.factory import get_provider
from app.services import memory as mem_service
from app.services.coding import build_coding_task

CODING_FIELDS = (
    "task", "task_context", "project_context",
    "requirements", "dependencies", "relevant_files", "acceptance_criteria",
)

DESCRIPTION = {
    "coding": "The coding agent proposes changes below. Approving runs the worker "
              "(OpenCode CLI, else the app's LLM) and updates the card.",
    "cleanup_orphans": "Removes cards whose parent no longer exists (interrupted AI runs), "
                       "together with their links and chat history. Preview first, then approve.",
    "delete_project": "Deletes the project and all its cards. Preview first, then approve.",
    "delete_node": "Deletes the card and its expanded children. This cannot be undone.",
}


def _task_from_payload(db: Session, payload: dict) -> CodingTask:
    payload = payload or {}
    node_id = payload.get("node_id")
    if node_id:
        node = db.get(models.Node, node_id)
        if node:
            return build_coding_task(db, node, str(payload.get("task") or ""))
    task = CodingTask(
        **{k: v for k, v in payload.items() if k in CODING_FIELDS and v is not None}
    )
    return task


def _propose_changes(task: CodingTask) -> dict:
    """Plan step: the AI proposes what it would change, without touching anything."""
    prompt = compose_prompt(task)
    try:
        agent = get_agent("coding")
        plan = get_provider().chat(
            [
                {"role": "system", "content": agent.system_prompt},
                {"role": "user", "content":
                    prompt + "\n\nPLAN ONLY — do NOT implement anything. Propose the exact "
                    "changes you would make: files to create or modify, the key implementation "
                    "steps, and how you would verify each acceptance criterion."},
            ],
            temperature=0.3,
        )
        proposal = str(plan).strip()[:4000]
    except Exception:
        proposal = "Review the composed task prompt below, then approve to execute."
    return {"prompt": prompt, "proposal": proposal}


# ---------------------------------------------------------------- coding

def _coding_title(payload: dict) -> str:
    t = str(payload.get("task") or "").strip()
    return f"Coding task: {t[:90]}" if t else "Coding task: execute a card"


def _coding_preview(db: Session, payload: dict) -> dict:
    task = _task_from_payload(db, payload)
    preview = _propose_changes(task)
    if task.acceptance_criteria:
        preview["acceptance_criteria"] = task.acceptance_criteria
    return preview


def _coding_execute(db: Session, a: models.Approval) -> dict:
    task = _task_from_payload(db, a.payload or {})
    node = db.get(models.Node, a.node_id) if a.node_id else None

    if node:
        node.status = "in_progress"
        db.commit()

    try:
        result = get_coding_provider().execute(task)
    except Exception as e:
        result = _error_result(task, str(e))

    out = {
        "provider": result.provider,
        "status": result.status,
        "summary": result.summary,
        "output": result.output,
        "prompt": result.prompt,
        "files_changed": result.files_changed,
        "error": result.error,
    }

    if node:
        if result.status == "done":
            node.status = "done"
            mem_service.add_memory(
                db, "project",
                f"Coding agent completed: {node.title}",
                node.project_id, node.id, kind="fact",
            )
        reply = result.summary
        if result.output:
            reply += "\n\n" + result.output[:2000]
        db.add(models.ChatMessage(
            project_id=node.project_id, node_id=node.id, role="assistant",
            content=reply or "Coding adapter finished.", agent="coding",
        ))
        out["node_id"] = node.id
        out["node_status"] = node.status
        db.commit()

    return out


def _error_result(task: CodingTask, message: str):
    from app.coding.base import CodingTaskResult
    return CodingTaskResult(
        provider="app", status="error", summary="Coding provider failed.",
        prompt=compose_prompt(task), error=message,
    )


# ---------------------------------------------------------------- cleanup orphans

def _orphans(db: Session, project_id: str) -> list[models.Node]:
    nodes = db.query(models.Node).filter(models.Node.project_id == project_id).all()
    ids = {n.id for n in nodes}
    return [n for n in nodes if n.parent_id and n.parent_id not in ids]


def _cleanup_preview(db: Session, payload: dict) -> dict:
    project_id = payload.get("project_id") or ""
    orphans = _orphans(db, project_id)
    removed_edges = sum(
        db.query(models.Edge).filter(
            models.Edge.project_id == project_id,
            (models.Edge.source_id == n.id) | (models.Edge.target_id == n.id),
        ).count()
        for n in orphans
    )
    return {
        "removed_nodes": len(orphans),
        "removed_edges": removed_edges,
        "orphans": [f"[{n.node_type}] {n.title}" for n in orphans],
    }


def _cleanup_execute(db: Session, a: models.Approval) -> dict:
    project_id = a.project_id or (a.payload or {}).get("project_id") or ""
    orphans = _orphans(db, project_id)
    removed_edges = 0
    for n in orphans:
        removed_edges += db.query(models.Edge).filter(
            models.Edge.project_id == project_id,
            (models.Edge.source_id == n.id) | (models.Edge.target_id == n.id),
        ).count()
        db.delete(n)
    if orphans:
        db.commit()
    return {
        "removed_nodes": len(orphans),
        "removed_edges": removed_edges,
        "detail": f"Removed {len(orphans)} orphaned cards." if orphans else "No orphaned cards found.",
    }


# ---------------------------------------------------------------- delete node

def _delete_preview(db: Session, payload: dict) -> dict:
    node = db.get(models.Node, payload.get("node_id") or "")
    if not node:
        return {"node": "? (already gone)", "children": [], "would_delete": 0}
    children = db.query(models.Node).filter(models.Node.parent_id == node.id).all()
    return {
        "node": f"[{node.node_type}] {node.title}",
        "children": [f"[{c.node_type}] {c.title}" for c in children],
        "would_delete": 1 + len(children),
    }


def _delete_execute(db: Session, a: models.Approval) -> dict:
    node = db.get(models.Node, a.node_id)
    if not node:
        return {"ok": False, "detail": "Card already gone."}
    title = node.title
    children = db.query(models.Node).filter(models.Node.parent_id == node.id).all()
    for c in children:
        db.delete(c)
    db.delete(node)
    db.commit()
    return {"ok": True, "deleted": title, "removed_children": len(children)}



# delete project
def _delete_project_preview(db, payload):
    pid = payload.get('project_id') or ''
    pr = db.get(models.Project, pid)
    if not pr:
        return {'project': '?', 'would_delete_nodes': 0}
    n = db.query(models.Node).filter(models.Node.project_id == pid).count()
    return {'project': pr.name, 'would_delete_nodes': n}

def _delete_project_execute(db, a):
    pid = a.project_id or (a.payload or {}).get('project_id') or ''
    pr = db.get(models.Project, pid)
    if not pr:
        return {'ok': False}
    nm = pr.name
    db.delete(pr)
    db.commit()
    return {'ok': True, 'deleted': nm}

# ---------------------------------------------------------------- registry

def _generic_title(payload: dict) -> str:
    node = payload.get("node")
    return f"Delete card: {node[:90]}" if node else "Delete card"


HANDLERS: dict[str, dict] = {
    "coding": {
        "title": _coding_title,
        "preview": _coding_preview,
        "execute": _coding_execute,
    },
    "cleanup_orphans": {
        "title": lambda payload: "Remove orphaned cards",
        "preview": _cleanup_preview,
        "execute": _cleanup_execute,
    },
    "delete_project": {
        "title": lambda payload: "Delete project",
        "preview": _delete_project_preview,
        "execute": _delete_project_execute,
    },
    "delete_node": {
        "title": _generic_title,
        "preview": _delete_preview,
        "execute": _delete_execute,
    },
}


def create_approval(
    db: Session,
    kind: str,
    project_id: str | None = None,
    node_id: str | None = None,
    payload: dict | None = None,
) -> models.Approval:
    """Run the preview for a kind and store it as a pending approval."""
    handler = HANDLERS.get(kind)
    if not handler:
        raise ValueError(f"Unknown approval kind '{kind}'")
    if project_id and not db.get(models.Project, project_id):
        raise ValueError("Project not found")
    if node_id and not db.get(models.Node, node_id):
        raise ValueError("Node not found")

    payload = payload or {}
    a = models.Approval(kind=kind, project_id=project_id, node_id=node_id, payload=payload)
    a.title = handler["title"](payload)
    a.description = DESCRIPTION.get(kind, "")
    a.preview = handler["preview"](db, payload)
    db.add(a)
    db.commit()
    db.refresh(a)
    return a


def approve_approval(db: Session, a: models.Approval) -> dict:
    """Execute a pending approval. Returns the action's result."""
    if a.status != "pending":
        raise ValueError(f"Approval is already {a.status}")
    handler = HANDLERS.get(a.kind)
    if not handler:
        raise ValueError(f"Unknown approval kind '{a.kind}'")
    try:
        result = handler["execute"](db, a)
    except Exception as e:
        a.status = "failed"
        a.decided_at = datetime.utcnow()
        db.commit()
        raise
    a.status = "executed"
    a.result = result
    a.decided_at = datetime.utcnow()
    db.commit()
    return result


def reject_approval(db: Session, a: models.Approval) -> models.Approval:
    if a.status != "pending":
        raise ValueError(f"Approval is already {a.status}")
    a.status = "rejected"
    a.decided_at = datetime.utcnow()
    db.commit()
    return a