from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app import models, schemas
from app.database import get_db
from app.services import memory as mem_service

router = APIRouter()


@router.get("", response_model=list[schemas.MemoryOut])
def list_memories(
    scope: str = Query("all"),
    project_id: str | None = None,
    node_id: str | None = None,
    db: Session = Depends(get_db),
):
    stmt = select(models.Memory).order_by(models.Memory.created_at.desc())
    if scope != "all":
        stmt = stmt.where(models.Memory.scope == scope)
    if node_id:
        stmt = stmt.where(models.Memory.node_id == node_id)
    elif project_id:
        stmt = stmt.where(or_(models.Memory.scope == "global", models.Memory.project_id == project_id))
    rows = db.execute(stmt).all()
    return [models.NodeSerializer.memory(m) for (m,) in rows]


@router.post("", response_model=schemas.MemoryOut)
def add_memory(body: schemas.MemoryCreate, db: Session = Depends(get_db)):
    if body.project_id and not db.get(models.Project, body.project_id):
        raise HTTPException(404, "Project not found")
    mem = mem_service.add_memory(
        db, body.scope, body.content, body.project_id, body.node_id, body.kind
    )
    return models.NodeSerializer.memory(mem)


@router.delete("/{memory_id}")
def delete_memory(memory_id: str, db: Session = Depends(get_db)):
    m = db.get(models.Memory, memory_id)
    if not m:
        raise HTTPException(404, "Memory not found")
    db.delete(m)
    db.commit()
    return {"ok": True}


@router.get("/search", response_model=schemas.SearchResponse)
def search_all(q: str, db: Session = Depends(get_db)):
    term = q.strip()
    if not term:
        return {"nodes": [], "memories": [], "messages": []}

    like = f"%{term}%"
    nodes = db.query(models.Node).filter(
        or_(models.Node.title.ilike(like), models.Node.description.ilike(like))
    ).limit(20).all()
    edge_ids = set()
    for n in nodes:
        edge_ids.add(n.project_id)

    memories = mem_service.search_memories(db, term, top_k=8)
    messages = db.query(models.ChatMessage).filter(
        models.ChatMessage.content.ilike(like)
    ).order_by(models.ChatMessage.created_at.desc()).limit(10).all()

    return {
        "nodes": [models.NodeSerializer.dump(n) for n in nodes],
        "memories": [models.NodeSerializer.memory(m) for m in memories],
        "messages": [models.NodeSerializer.chat(m) for m in messages],
    }