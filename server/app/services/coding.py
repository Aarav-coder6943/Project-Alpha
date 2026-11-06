"""The planner's job: compose a CodingTask from a Project Alpha node.

Project Alpha is the orchestration layer; a coding provider (OpenCode, LLM) is the
worker. This service gathers everything the worker needs from the graph —
task spec, requirements, dependencies, relevant files, acceptance criteria —
without touching any provider code.
"""

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app import models
from app.coding.base import CodingTask


def build_coding_task(db: Session, node: models.Node, instruction: str = "") -> CodingTask:
    meta = node.meta or {}
    spec = meta.get("task") if isinstance(meta.get("task"), dict) else None

    task_text = instruction.strip() or (
        str(spec.get("objective") or "").strip() if spec and spec.get("objective") else node.title
    )

    # ---- task context: description + attached task spec + notes ----
    context_parts: list[str] = []
    if node.description:
        context_parts.append(node.description)
    if spec:
        if spec.get("required_context"):
            context_parts.append(f"Required context: {spec['required_context']}")
        if spec.get("inputs"):
            context_parts.append("Inputs: " + ", ".join(str(i) for i in spec["inputs"]))
        if spec.get("expected_output"):
            context_parts.append(f"Expected output: {spec['expected_output']}")
    if meta.get("notes"):
        context_parts.append(f"Notes: {meta['notes']}")
    if meta.get("prompt") and not instruction:
        context_parts.append(f"Execution prompt: {meta['prompt']}")

    # ---- project context: name, description, relevant project memory ----
    project = node.project
    project_parts = [f"# {project.name}"]
    if project.description:
        project_parts.append(project.description)
    # durable project memory (PROMPT 19): decisions, chosen technology,
    # budget, constraints, requirements, rejected alternatives, discoveries
    context_kinds = [
        "technology", "budget", "requirement", "constraint", "decision",
        "rejected_alternative", "discovery", "preference", "fact",
    ]
    decisions = (
        db.query(models.Memory)
        .filter(
            models.Memory.kind.in_(context_kinds),
            or_(models.Memory.scope == "global", models.Memory.project_id == node.project_id),
        )
        .order_by(models.Memory.created_at.desc())
        .limit(6)
        .all()
    )
    for m in decisions:
        project_parts.append(f"- [{m.kind}] {m.content[:200]}")

    # ---- requirements: Requirement/Checklist cards in the project + spec context ----
    requirements: list[str] = []
    if spec and spec.get("required_context"):
        requirements.append(f"Required context: {spec['required_context']}")
    req_nodes = (
        db.query(models.Node)
        .filter(
            models.Node.project_id == node.project_id,
            models.Node.node_type.in_(["Requirement", "Checklist"]),
        )
        .order_by(models.Node.created_at)
        .limit(8)
        .all()
    )
    for r in req_nodes:
        line = f"[{r.node_type}] {r.title}"
        if r.description:
            line += f" — {r.description[:150]}"
        requirements.append(line)

    # ---- parent chain (shallow) ----
    parent = db.get(models.Node, node.parent_id) if node.parent_id else None
    for _ in range(2):
        if not parent:
            break
        context_parts.append(f"Parent card: {parent.title} [{parent.node_type}] ({parent.status})")
        parent = db.get(models.Node, parent.parent_id) if parent.parent_id else None

    # ---- dependencies: cards this node depends on / blocks ----
    deps: list[str] = []
    for e in node.edges_in:
        if e.relation == "depends_on" and e.source and e.source.id != node.id:
            deps.append(f"{e.source.title} ({e.source.status})")
    for e in node.edges_out:
        if e.relation == "depends_on" and e.target:
            deps.append(f"blocks: {e.target.title} ({e.target.status})")

    # ---- relevant files: attached files + links ----
    files = [str(f) for f in (meta.get("files") or []) if str(f).strip()]
    links = [str(l) for l in (meta.get("links") or []) if str(l).strip()]
    relevant_files = files + [f"link: {l}" for l in links[:5]]

    # ---- acceptance criteria: task spec > checklist > card-level meta ----
    criteria: list[str] = []
    if spec and spec.get("completion_criteria"):
        criteria = [str(c) for c in spec["completion_criteria"] if str(c).strip()]
    elif meta.get("checklist"):
        criteria = [str(c) for c in meta["checklist"] if str(c).strip()]

    return CodingTask(
        task=task_text,
        task_context="\n".join(context_parts),
        project_context="\n".join(project_parts),
        requirements=requirements,
        dependencies=deps,
        relevant_files=relevant_files,
        acceptance_criteria=criteria,
    )