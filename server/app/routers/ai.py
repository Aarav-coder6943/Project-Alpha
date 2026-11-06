from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy.orm import Session

from app import models, schemas
from app.database import get_db
from app.llm.factory import get_provider_info
from app.services import ai_service

router = APIRouter()


def _background_extract(project_id: str | None, node_id: str | None,
                        user_text: str, reply_text: str) -> None:
    """Distill durable project memory from a chat turn without blocking the reply.
    Runs after the response is sent, on its own DB session."""
    try:
        from app.database import SessionLocal
        from app.services import memory as mem_service
        db = SessionLocal()
        try:
            mem_service.extract_turn_memories(db, project_id, node_id, user_text, reply_text)
        finally:
            db.close()
    except Exception:
        pass


@router.post("/brain-dump/clarify", response_model=schemas.ClarifyResponse)
def clarify(body: schemas.ClarifyRequest, db: Session = Depends(get_db)):
    if not body.text.strip():
        raise HTTPException(400, "Text is empty")
    try:
        return ai_service.process_clarify(db, body.project_id, body.text)
    except ValueError as e:
        raise HTTPException(404, str(e))
    except Exception as e:
        raise HTTPException(500, f"AI error: {e}")


@router.post("/brain-dump", response_model=schemas.BrainDumpResponse)
def brain_dump(body: schemas.BrainDumpRequest, db: Session = Depends(get_db)):
    if not body.text.strip():
        raise HTTPException(400, "Text is empty")
    try:
        return ai_service.process_plan(
            db, body.project_id, body.text,
            [a.model_dump() for a in body.answers],
        )
    except ai_service.PlanValidationError as e:
        raise HTTPException(422, f"AI response failed validation: {e}")
    except ValueError as e:
        raise HTTPException(404, str(e))
    except Exception as e:
        raise HTTPException(500, f"AI error: {e}")


@router.post("/projects/{project_id}/chat", response_model=schemas.ChatResponse)
def project_chat(project_id: str, body: schemas.ChatRequest, background_tasks: BackgroundTasks,
                 db: Session = Depends(get_db)):
    project = db.get(models.Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    reply, agent = ai_service.project_chat(db, project, body.message, body.history)
    db.add(models.ChatMessage(project_id=project_id, role="user", content=body.message, agent=agent))
    msg = models.ChatMessage(project_id=project_id, role="assistant", content=reply, agent=agent)
    db.add(msg)
    db.commit()
    background_tasks.add_task(_background_extract, project_id, None, body.message, reply)
    info = get_provider_info()
    return {"reply": reply, "agent": agent, "provider": info["provider"], "model": info["model"], "message_id": msg.id}


@router.post("/nodes/{node_id}/chat", response_model=schemas.ChatResponse)
def node_chat(node_id: str, body: schemas.ChatRequest, background_tasks: BackgroundTasks,
              db: Session = Depends(get_db)):
    node = db.get(models.Node, node_id)
    if not node:
        raise HTTPException(404, "Node not found")
    reply, agent = ai_service.node_chat(db, node, body.message, body.history)
    db.add(models.ChatMessage(project_id=node.project_id, node_id=node.id, role="user", content=body.message, agent=agent))
    msg = models.ChatMessage(project_id=node.project_id, node_id=node.id, role="assistant", content=reply, agent=agent)
    db.add(msg)
    db.commit()
    background_tasks.add_task(_background_extract, node.project_id, node.id, body.message, reply)
    info = get_provider_info()
    return {"reply": reply, "agent": agent, "provider": info["provider"], "model": info["model"], "message_id": msg.id}


@router.get("/nodes/{node_id}/messages")
def node_messages(node_id: str, db: Session = Depends(get_db)):
    msgs = db.query(models.ChatMessage).filter(models.ChatMessage.node_id == node_id) \
        .order_by(models.ChatMessage.created_at).all()
    return [models.NodeSerializer.chat(m) for m in msgs]


@router.get("/projects/{project_id}/messages")
def project_messages(project_id: str, db: Session = Depends(get_db)):
    msgs = db.query(models.ChatMessage).filter(models.ChatMessage.project_id == project_id,
                                               models.ChatMessage.node_id.is_(None)) \
        .order_by(models.ChatMessage.created_at).all()
    return [models.NodeSerializer.chat(m) for m in msgs]


def _agent_instruction(node: models.Node) -> str:
    """Execution instruction for a node: the attached executable task spec
    wins over a free-form prompt, so running an agent executes the task."""
    meta = node.meta or {}
    task = meta.get("task")
    if isinstance(task, dict) and str(task.get("objective") or "").strip():
        parts = [f"Objective: {task['objective']}"]
        if task.get("required_context"):
            parts.append(f"Required context: {task['required_context']}")
        if task.get("inputs"):
            parts.append("Inputs:\n" + "\n".join(f"- {i}" for i in task["inputs"]))
        if task.get("expected_output"):
            parts.append(f"Expected output: {task['expected_output']}")
        if task.get("completion_criteria"):
            parts.append(
                "Completion criteria:\n"
                + "\n".join(f"- {c}" for c in task["completion_criteria"])
            )
        return "Execute this actionable task. Work until every completion criterion is satisfied:\n\n" + "\n".join(parts)
    return meta.get("prompt", "Do the work for this card.")


@router.post("/nodes/{node_id}/agent", response_model=schemas.AgentRunResponse)
def run_agent(node_id: str, body: schemas.AgentRunRequest, db: Session = Depends(get_db)):
    node = db.get(models.Node, node_id)
    if not node:
        raise HTTPException(404, "Node not found")
    instruction = body.instruction or _agent_instruction(node)
    reply, agent = ai_service.node_chat(db, node, instruction, [])
    return {"reply": reply, "agent": agent, "provider": get_provider_info()["provider"], "model": get_provider_info()["model"]}