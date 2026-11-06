from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app import models, schemas
from app.database import get_db
from app.services.graph import effective_status

router = APIRouter()


@router.get("/{project_id}/graph")
def get_graph(project_id: str, db: Session = Depends(get_db)):
    if not db.get(models.Project, project_id):
        raise HTTPException(404, "Project not found")
    nodes = db.query(models.Node).filter(models.Node.project_id == project_id).all()
    edges = db.query(models.Edge).filter(models.Edge.project_id == project_id).all()
    return {
        "nodes": [models.NodeSerializer.dump(n, effective_status(db, n)) for n in nodes],
        "edges": [models.NodeSerializer.edge(e) for e in edges],
    }


@router.post("/{project_id}/edges")
def create_edge(project_id: str, body: schemas.EdgeCreate, db: Session = Depends(get_db)):
    if not db.get(models.Project, project_id):
        raise HTTPException(404, "Project not found")
    src = db.get(models.Node, body.source_id)
    tgt = db.get(models.Node, body.target_id)
    if not src or not tgt or src.project_id != project_id or tgt.project_id != project_id:
        raise HTTPException(400, "Both nodes must belong to the project")
    if body.source_id == body.target_id:
        raise HTTPException(400, "Cannot link a node to itself")

    exists = db.query(models.Edge).filter(
        models.Edge.source_id == body.source_id,
        models.Edge.target_id == body.target_id,
        models.Edge.relation == body.relation,
    ).first()
    if exists:
        raise HTTPException(409, "Edge already exists")

    edge = models.Edge(project_id=project_id, source_id=body.source_id,
                       target_id=body.target_id, relation=body.relation, label=body.label)
    db.add(edge)
    db.commit()
    db.refresh(edge)
    return models.NodeSerializer.edge(edge)


@router.post("/{project_id}/layout")
def save_layout(project_id: str, body: dict, db: Session = Depends(get_db)):
    """body: {"positions": [{"id": "...", "x": 0, "y": 0}, ...]}"""
    for pos in body.get("positions", []):
        node = db.get(models.Node, pos["id"])
        if node and node.project_id == project_id:
            node.x = int(pos.get("x", node.x))
            node.y = int(pos.get("y", node.y))
    db.commit()
    return {"ok": True}