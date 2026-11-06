from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app import models, schemas
from app.database import get_db
from app.services import approvals

router = APIRouter()


@router.post("", response_model=schemas.ApprovalOut)
def create_approval(body: schemas.ApprovalCreate, db: Session = Depends(get_db)):
    """Preview an AI action and store it as a pending approval. Nothing runs
    until the user approves."""
    try:
        a = approvals.create_approval(
            db, body.kind, body.project_id, body.node_id, body.payload or {}
        )
    except ValueError as e:
        raise HTTPException(400, str(e))
    return models.NodeSerializer.approval(a)


@router.get("", response_model=list[schemas.ApprovalOut])
def list_approvals(project_id: Optional[str] = None, status: Optional[str] = None,
                   db: Session = Depends(get_db)):
    q = db.query(models.Approval)
    if project_id:
        q = q.filter(models.Approval.project_id == project_id)
    if status:
        q = q.filter(models.Approval.status == status)
    rows = q.order_by(models.Approval.created_at.desc()).limit(200).all()
    return [models.NodeSerializer.approval(a) for a in rows]


@router.get("/{approval_id}", response_model=schemas.ApprovalOut)
def get_approval(approval_id: str, db: Session = Depends(get_db)):
    a = db.get(models.Approval, approval_id)
    if not a:
        raise HTTPException(404, "Approval not found")
    return models.NodeSerializer.approval(a)


@router.post("/{approval_id}/approve", response_model=schemas.ApprovalApproveResponse)
def approve(approval_id: str, db: Session = Depends(get_db)):
    """Execute the approved action and return its result."""
    a = db.get(models.Approval, approval_id)
    if not a:
        raise HTTPException(404, "Approval not found")
    try:
        result = approvals.approve_approval(db, a)
    except ValueError as e:
        raise HTTPException(409, str(e))
    except Exception as e:
        raise HTTPException(500, f"Execution failed: {e}")
    return {"approval": models.NodeSerializer.approval(a), "result": result}


@router.post("/{approval_id}/reject", response_model=schemas.ApprovalOut)
def reject(approval_id: str, db: Session = Depends(get_db)):
    a = db.get(models.Approval, approval_id)
    if not a:
        raise HTTPException(404, "Approval not found")
    try:
        a = approvals.reject_approval(db, a)
    except ValueError as e:
        raise HTTPException(409, str(e))
    return models.NodeSerializer.approval(a)


@router.delete("/{approval_id}")
def dismiss(approval_id: str, db: Session = Depends(get_db)):
    """Remove a pending approval from the review queue without executing it."""
    a = db.get(models.Approval, approval_id)
    if not a:
        raise HTTPException(404, "Approval not found")
    if a.status != "pending":
        raise HTTPException(409, "Only pending approvals can be dismissed")
    db.delete(a)
    db.commit()
    return {"ok": True}