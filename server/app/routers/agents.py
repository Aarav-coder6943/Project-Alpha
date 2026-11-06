import json

from fastapi import APIRouter, HTTPException

from app import schemas
from app.agents import AGENTS, get_agent
from app.llm.factory import get_provider_info

router = APIRouter()


def _info(name: str) -> dict:
    a = AGENTS[name]
    return {
        "name": a.name,
        "description": a.description,
        "capabilities": a.capabilities,
        "input_schema": a.input_schema,
        "output_schema": a.output_schema,
    }


@router.get("", response_model=list[schemas.AgentOut])
def list_agents():
    """All registered agents: name, description, capabilities, and schemas."""
    return [_info(name) for name in AGENTS]


@router.get("/{name}", response_model=schemas.AgentOut)
def get_agent_info(name: str):
    if name not in AGENTS:
        raise HTTPException(404, f"Agent '{name}' not found")
    return _info(name)


@router.post("/{name}/execute", response_model=schemas.AgentExecuteResponse)
def execute_agent(name: str, body: schemas.AgentExecuteRequest):
    """Run an agent's execution method with the app's configured AI provider.

    body: {"context": "...", "input": "..."} — input may be free text or a
    dict matching the agent's input schema. Structured agents return JSON.
    """
    if name not in AGENTS:
        raise HTTPException(404, f"Agent '{name}' not found")
    try:
        out = get_agent(name).execute(body.context, body.input)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        raise HTTPException(500, f"Agent error: {e}")
    info = get_provider_info()
    if isinstance(out, dict):
        return {
            "agent": name,
            "structured": out,
            "reply": json.dumps(out, indent=2, ensure_ascii=False),
            "provider": info["provider"],
            "model": info["model"],
        }
    return {
        "agent": name,
        "reply": str(out),
        "provider": info["provider"],
        "model": info["model"],
    }