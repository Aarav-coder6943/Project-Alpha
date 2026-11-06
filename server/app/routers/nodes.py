from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app import models, schemas
from app.database import get_db
from app.llm.factory import get_provider_info
from app.services.ai_service import autonomous_dump, expand_node
from app.services.graph import effective_status
from app.services import memory as mem_service

router = APIRouter()


@router.post("/projects/{project_id}/nodes", response_model=schemas.NodeOut)
def create_node(project_id: str, body: schemas.NodeCreate, db: Session = Depends(get_db)):
    if not db.get(models.Project, project_id):
        raise HTTPException(404, "Project not found")
    if body.node_type not in schemas.NODE_TYPES:
        raise HTTPException(400, f"node_type must be one of {schemas.NODE_TYPES}")
    meta = {**{"files": [], "images": [], "links": [], "notes": "", "agent": "research",
               "priority": "none", "tags": []}, **body.meta}
    node = models.Node(
        project_id=project_id, title=body.title, node_type=body.node_type,
        description=body.description, status=body.status, x=body.x, y=body.y,
        parent_id=body.parent_id, meta=meta,
    )
    db.add(node)
    db.commit()
    db.refresh(node)
    return models.NodeSerializer.dump(node)


@router.get("/projects/{project_id}/nodes")
def list_nodes(project_id: str, db: Session = Depends(get_db)):
    if not db.get(models.Project, project_id):
        raise HTTPException(404, "Project not found")
    nodes = db.query(models.Node).filter(models.Node.project_id == project_id).all()
    return [models.NodeSerializer.dump(n, effective_status(db, n)) for n in nodes]


@router.patch("/nodes/{node_id}", response_model=schemas.NodePatch)
def patch_node(node_id: str, body: schemas.NodePatch, db: Session = Depends(get_db)):
    node = db.get(models.Node, node_id)
    if not node:
        raise HTTPException(404, "Node not found")
    data = body.model_dump(exclude_unset=True)
    was_done = node.status == "done"
    for key, value in data.items():
        if key == "meta" and value is not None:
            merged = dict(node.meta or {})
            merged.update(value)
            setattr(node, key, merged)
        elif value is not None:
            setattr(node, key, value)
    # autonomous memory: completing a card is a project fact
    if not was_done and node.status == "done":
        mem_service.add_memory(
            db, "project",
            f"Completed: {node.title}" + (f" — {node.description[:180]}" if node.description else ""),
            node.project_id, node.id, kind="fact",
        )
    db.commit()
    db.refresh(node)
    return models.NodeSerializer.dump(node, effective_status(db, node))


@router.delete("/edges/{edge_id}")
def delete_edge(edge_id: str, db: Session = Depends(get_db)):
    edge = db.get(models.Edge, edge_id)
    if not edge:
        raise HTTPException(404, "Edge not found")
    db.delete(edge)
    db.commit()
    return {"ok": True}


@router.delete("/nodes/{node_id}")
def delete_node(node_id: str, db: Session = Depends(get_db)):
    node = db.get(models.Node, node_id)
    if not node:
        raise HTTPException(404, "Node not found")
    # cascade children (plan expansion) too
    children = db.query(models.Node).filter(models.Node.parent_id == node_id).all()
    for c in children:
        db.delete(c)
    db.delete(node)
    db.commit()
    return {"ok": True}


@router.post("/nodes/{node_id}/expand", response_model=schemas.ExpandResponse)
def node_expand(node_id: str, db: Session = Depends(get_db)):
    node = db.get(models.Node, node_id)
    if not node:
        raise HTTPException(404, "Node not found")
    try:
        return expand_node(db, node)
    except ValueError as e:
        raise HTTPException(500, str(e))


@router.post("/nodes/{node_id}/dump", response_model=schemas.NodeDumpResponse)
def node_dump(node_id: str, body: schemas.NodeDumpRequest, db: Session = Depends(get_db)):
    """Autonomous AI Dump: expand any node into a mapped idea space."""
    node = db.get(models.Node, node_id)
    if not node:
        raise HTTPException(404, "Node not found")
    try:
        return autonomous_dump(db, node, body.text)
    except ValueError as e:
        raise HTTPException(500, str(e))
    except Exception as e:
        raise HTTPException(500, f"AI error: {e}")


@router.get("/nodes/{node_id}/actions")
def node_actions(node_id: str, db: Session = Depends(get_db)):
    """Contextual AI actions available for this card's type."""
    node = db.get(models.Node, node_id)
    if not node:
        raise HTTPException(404, "Node not found")
    return {"actions": ai_service.available_actions(node.node_type)}


@router.post("/nodes/{node_id}/action", response_model=schemas.AgentRunResponse)
def node_action(node_id: str, body: schemas.NodeActionRequest, db: Session = Depends(get_db)):
    """Run a contextual AI action on a card. The reply is saved to the card's chat."""
    node = db.get(models.Node, node_id)
    if not node:
        raise HTTPException(404, "Node not found")
    try:
        reply, agent = ai_service.run_node_action(db, node, body.action)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        raise HTTPException(500, f"AI error: {e}")
    db.add(models.ChatMessage(
        project_id=node.project_id, node_id=node.id, role="assistant", content=reply, agent=agent,
    ))
    db.commit()
    info = get_provider_info()
    return {"reply": reply, "agent": agent, "provider": info["provider"], "model": info["model"]}