from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app import models, schemas
from app.database import get_db
from app.services import approvals

router = APIRouter()

_TASK_FIELDS = (
    "task", "task_context", "project_context",
    "requirements", "dependencies", "relevant_files", "acceptance_criteria",
)


@router.post("/code/execute", response_model=schemas.ApprovalOut)
def execute_code_task(body: schemas.CodingTaskRequest, db: Session = Depends(get_db)):
    """Plan a raw coding task: the AI proposes changes, the request lands as a
    pending approval. Nothing executes until the user approves."""
    payload = body.model_dump()
    if not str(payload.get("task") or "").strip():
        raise HTTPException(400, "'task' is required")
    try:
        a = approvals.create_approval(db, "coding", payload=payload)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return models.NodeSerializer.approval(a)


@router.post("/nodes/{node_id}/code", response_model=schemas.ApprovalOut)
def run_node_code(node_id: str, body: Optional[schemas.CodingTaskRequest] = None,
                  db: Session = Depends(get_db)):
    """Compose a CodingTask from a card's full context (planner), have the AI
    propose changes, and store it as a pending approval. Approving
    (POST /api/approvals/{id}/approve) runs the coding provider and updates
    the card — its chat gets the result and its status moves to done."""
    node = db.get(models.Node, node_id)
    if not node:
        raise HTTPException(404, "Node not found")

    payload: dict = {}
    if body:
        for f in _TASK_FIELDS:
            v = getattr(body, f)
            if v:
                payload[f] = v
    try:
        a = approvals.create_approval(
            db, "coding", project_id=node.project_id, node_id=node.id, payload=payload
        )
    except ValueError as e:
        raise HTTPException(400, str(e))
    return models.NodeSerializer.approval(a)