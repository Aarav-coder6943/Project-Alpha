import logging

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import Integer, cast, func
from sqlalchemy.orm import Session

from app import models, schemas
from app.database import get_db
from app.services import approvals
from app.services.graph import PROGRESS_DECIMALS, compute_progress

logger = logging.getLogger(__name__)
router = APIRouter()


def _proj_out(p, node_count: int, done_count: int) -> dict:
    return {
        "id": p.id,
        "name": p.name,
        "description": p.description,
        "color": p.color,
        "created_at": p.created_at.isoformat() if p.created_at else None,
        "updated_at": p.updated_at.isoformat() if p.updated_at else None,
        "node_count": node_count,
        "done_count": done_count,
        "progress": round(done_count / node_count, PROGRESS_DECIMALS) if node_count else 0.0,
    }


@router.get("", response_model=list[schemas.ProjectOut])
def list_projects(db: Session = Depends(get_db)):
    # WP6: single GROUP BY for counts (no per-project Node query)
    rows = (
        db.query(
            models.Project,
            func.count(models.Node.id),
            func.sum(cast(models.Node.status == "done", Integer)),
        )
        .outerjoin(models.Node, models.Node.project_id == models.Project.id)
        .group_by(models.Project.id)
        .order_by(models.Project.updated_at.desc())
        .all()
    )
    return [_proj_out(p, total or 0, done or 0) for p, total, done in rows]


@router.post("", response_model=schemas.ProjectOut)
def create_project(body: schemas.ProjectCreate, db: Session = Depends(get_db)):
    p = models.Project(name=body.name, description=body.description)
    db.add(p)
    db.commit()
    db.refresh(p)
    return _proj_out(p, 0, 0)


@router.get("/{project_id}", response_model=schemas.ProjectOut)
def get_project(project_id: str, db: Session = Depends(get_db)):
    p = db.get(models.Project, project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    total, done = (
        db.query(func.count(models.Node.id), func.sum(cast(models.Node.status == "done", Integer)))
        .filter(models.Node.project_id == p.id)
        .one()
    )
    return _proj_out(p, total or 0, done or 0)


@router.patch("/{project_id}", response_model=schemas.ProjectOut)
def patch_project(project_id: str, body: schemas.ProjectPatch, db: Session = Depends(get_db)):
    p = db.get(models.Project, project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    data = body.model_dump(exclude_unset=True)
    for key, value in data.items():
        if value is not None:
            setattr(p, key, value)
    db.commit()
    db.refresh(p)
    total, done = (
        db.query(func.count(models.Node.id), func.sum(cast(models.Node.status == "done", Integer)))
        .filter(models.Node.project_id == p.id)
        .one()
    )
    return _proj_out(p, total or 0, done or 0)


@router.delete("/{project_id}")
def delete_project(project_id: str, confirmed: bool = False, db: Session = Depends(get_db)):
    p = db.get(models.Project, project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    if not confirmed:
        # WP9b: stage approval instead of irreversible delete
        try:
            a = approvals.create_approval(db, "delete_project", project_id=p.id, payload={"project_id": p.id})
        except ValueError as e:
            raise HTTPException(400, str(e))
        logger.info("Delete staged as approval %s project=%s", a.id, p.id)
        return {"ok": False, "approval": models.NodeSerializer.approval(a), "detail": "Delete requires approval OR ?confirmed=true"}
    db.delete(p)
    db.commit()
    logger.info("Project %s deleted with confirmed=true", project_id)
    return {"ok": True, "project_id": project_id}


@router.post("/{project_id}/cleanup", response_model=schemas.ApprovalOut)
def cleanup_project(project_id: str, db: Session = Depends(get_db)):
    p = db.get(models.Project, project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    try:
        a = approvals.create_approval(db, "cleanup_orphans", project_id=p.id, payload={"project_id": p.id})
    except ValueError as e:
        raise HTTPException(400, str(e))
    return models.NodeSerializer.approval(a)


@router.get("/{project_id}/export", response_model=schemas.ProjectExport)
def export_project(project_id: str, db: Session = Depends(get_db)):
    p = db.get(models.Project, project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    nodes = db.query(models.Node).filter(models.Node.project_id == p.id).all()
    edges = db.query(models.Edge).filter(models.Edge.project_id == p.id).all()
    mems = db.query(models.Memory).filter(
        (models.Memory.project_id == p.id) | (models.Memory.scope == "global")
    ).all()
    msgs = db.query(models.ChatMessage).filter(models.ChatMessage.project_id == p.id).all()
    return {
        "version": "1",
        "project": {
            "name": p.name, "description": p.description, "color": p.color,
        },
        "nodes": [models.NodeSerializer.dump(n) for n in nodes],
        "edges": [models.NodeSerializer.edge(e) for e in edges],
        "memories": [models.NodeSerializer.memory(m) for m in mems],
        "messages": [models.NodeSerializer.chat(m) for m in msgs],
    }


@router.post("/import", response_model=schemas.ProjectOut)
def import_project(body: schemas.ProjectExport, db: Session = Depends(get_db)):
    """Restore an exported project as a new project (transactional, WP9b)."""
    # Validate BEFORE any DB writes so partial failures roll back cleanly
    for spec in body.nodes:
        if not isinstance(spec, dict) or not spec.get("id"):
            raise HTTPException(400, "Invalid import: every node needs an id")
        nt = spec.get("node_type", "Task")
        if nt not in schemas.NODE_TYPES:
            logger.warning("Import node_type %s not in allowlist — keeping as-is", nt)
        st = spec.get("status", "todo")
        if st not in schemas.STATUSES:
            raise HTTPException(400, f"Invalid import: unknown status '{st}'")
    for spec in body.edges:
        rel = spec.get("relation", "depends_on")
        if rel not in schemas.RELATIONS:
            raise HTTPException(400, f"Invalid import: unknown relation '{rel}'")
    try:
        meta = body.project or {}
        p = models.Project(
            name=str(meta.get("name", "Imported project"))[:255],
            description=str(meta.get("description", "")),
            color=str(meta.get("color", "#7c6cf0")),
        )
        db.add(p)
        db.flush()
        id_map: dict[str, str] = {}
        created_nodes: list[models.Node] = []
        for spec in body.nodes:
            n = models.Node(
                project_id=p.id,
                title=str(spec.get("title", "Untitled"))[:500],
                node_type=spec.get("node_type", "Task"),
                status=spec.get("status", "todo"),
                description=spec.get("description", ""),
                x=int(spec.get("x", 0) or 0),
                y=int(spec.get("y", 0) or 0),
                meta=spec.get("meta") or {},
            )
            db.add(n)
            db.flush()
            id_map[spec["id"]] = n.id
            created_nodes.append(n)
        for spec in body.nodes:
            pid = spec.get("parent_id")
            if pid and pid in id_map:
                n = db.get(models.Node, id_map[spec["id"]])
                n.parent_id = id_map[pid]
        for spec in body.edges:
            s, t = spec.get("source_id"), spec.get("target_id")
            if s in id_map and t in id_map and s != t:
                db.add(models.Edge(
                    project_id=p.id,
                    source_id=id_map[s],
                    target_id=id_map[t],
                    relation=spec.get("relation", "depends_on"),
                    label=spec.get("label", ""),
                ))
        for spec in body.memories:
            if spec.get("scope") == "project" or spec.get("project_id"):
                db.add(models.Memory(
                    scope=spec.get("scope", "project"),
                    project_id=p.id,
                    node_id=id_map.get(spec.get("node_id") or ""),
                    kind=spec.get("kind", "note"),
                    content=spec.get("content", "")[:4000],
                ))
        for spec in body.messages:
            db.add(models.ChatMessage(
                project_id=p.id,
                node_id=id_map.get(spec.get("node_id") or ""),
                role=spec.get("role", "user"),
                content=spec.get("content", "")[:8000],
                agent=spec.get("agent", ""),
            ))
        db.commit()
        db.refresh(p)
    except (KeyError, ValueError, TypeError) as exc:
        db.rollback()
        logger.warning("Import failed and rolled back: %s", exc)
        raise HTTPException(400, f"Import failed (rolled back): {exc}")
    return _proj_out(p, len(body.nodes), 0)
