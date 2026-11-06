import re

from sqlalchemy.orm import Session

from app import models
from app.agents import AGENT_NAMES, get_agent
from app.llm.factory import get_provider
from app.schemas import NODE_TYPES, RELATIONS
from app.services import attachments as attachment_content, memory as mem_service

# Contextual AI actions. `types: None` means available on every card type;
# otherwise the action only shows for the listed node types.
NODE_ACTIONS: dict[str, dict] = {
    "research": {
        "label": "Research this",
        "agent": "research",
        "types": ["Task", "Idea", "Question", "Research", "Risk", "Bug", "Feature", "Requirement",
                  "Goal", "Project", "AI Dump", "Decision", "Code", "Website", "GitHub Repo",
                  "Prompt", "Agent", "Milestone"],
        "prompt": lambda n: (
            f"Research the topic of the card “{n.title}” ({n.node_type}).\n"
            f"Card description: {n.description or 'none'}\n"
            "Find the key facts, the main options, and where to look (sources, docs, links). "
            "Be concrete and act like a senior researcher. Return a focused briefing."
        ),
    },
    "break_down": {
        "label": "Break this into tasks",
        "agent": "planning",
        "types": ["Task", "Feature", "Idea", "Goal", "Project", "AI Dump", "Requirement", "Code",
                  "Bug", "Research", "Prompt"],
        "prompt": lambda n: (
            f"Break the card “{n.title}” into concrete, ordered tasks.\n"
            "Cover research → design → implementation → verification. "
            "Return numbered steps, each short and actionable."
        ),
    },
    "explain": {
        "label": "Explain this",
        "agent": "writing",
        "types": None,
        "prompt": lambda n: (
            f"Explain the card “{n.title}” in plain language: what it is, why it exists, "
            f"and what it means for the rest of the project. Keep it concise and clear."
        ),
    },
    "alternatives": {
        "label": "Find alternatives",
        "agent": "research",
        "types": ["Task", "Idea", "Question", "Research", "Requirement", "Code", "Feature",
                  "Website", "GitHub Repo", "Decision", "Risk", "Bug", "Prompt"],
        "prompt": lambda n: (
            f"Propose 2-4 realistic alternatives for how to approach “{n.title}”.\n"
            "For each: one-line description plus trade-offs. End with a recommendation."
        ),
    },
    "estimate": {
        "label": "Estimate difficulty",
        "agent": "planning",
        "types": ["Task", "Feature", "Code", "Bug", "Idea", "Goal", "Milestone", "Research",
                  "AI Dump", "Requirement", "Project"],
        "prompt": lambda n: (
            f"Estimate the work for “{n.title}”: difficulty (trivial/easy/medium/hard/expert), "
            "time in hours, cost in USD, risk (low/medium/high), and confidence (0-1). "
            "Justify each number briefly."
        ),
    },
    "risks": {
        "label": "Identify risks",
        "agent": "research",
        "types": ["Task", "Feature", "Code", "Bug", "Idea", "Goal", "Milestone", "Project",
                  "AI Dump", "Requirement", "Research", "Risk"],
        "prompt": lambda n: (
            f"Identify the top risks, failure modes, and blockers for “{n.title}”.\n"
            "For each risk give a one-line mitigation."
        ),
    },
    "checklist": {
        "label": "Create checklist",
        "agent": "planning",
        "types": ["Task", "Feature", "Code", "Bug", "Idea", "Project", "Goal", "Milestone",
                  "AI Dump", "Requirement", "Research", "Checklist"],
        "prompt": lambda n: (
            f"Produce a concrete checklist of 5-12 verifiable items to consider "
            f"“{n.title}” done. Every item must be checkable."
        ),
    },
    "plan": {
        "label": "Generate implementation plan",
        "agent": "planning",
        "types": ["Task", "Code", "Feature", "Bug", "Idea", "Project", "Goal", "AI Dump",
                  "Requirement", "Research"],
        "prompt": lambda n: (
            f"Generate an implementation plan for “{n.title}”: phases, ordered steps, "
            "and how to verify each phase. Be practical and specific."
        ),
    },
    "taskify": {
        "label": "Convert to actionable task",
        "agent": "planning",
        "types": ["Idea", "Task", "Feature", "Requirement", "Bug", "Code", "Research",
                  "Question", "AI Dump", "Checklist", "Prompt", "Milestone", "Goal",
                  "Project"],
        "prompt": lambda n: (
            f"Convert the card “{n.title}” ({n.node_type}) into a fully executable task.\n"
            f"Card description: {n.description or 'none'}\n"
            "The card may still be an idea or a rough plan — make it executable. Return:\n"
            "- objective: one sentence stating exactly what must be accomplished\n"
            "- required_context: what the executor must know (project facts, decisions, constraints)\n"
            "- inputs: concrete materials the executor needs (files, links, resources, information)\n"
            "- expected_output: the deliverable this task produces\n"
            "- completion_criteria: 2-6 verifiable, checkable criteria that prove it is done\n"
            "- recommended_agent: the Project Alpha agent best suited to execute it "
            "(research, coding, writing, planning, testing, debugging, design, documentation)\n"
            "Be concrete and specific — no vague wording."
        ),
    },
    "summarize": {
        "label": "Summarize",
        "agent": "writing",
        "types": None,
        "prompt": lambda n: (
            f"Summarize the card “{n.title}” in 3-5 sentences: purpose, current status, "
            "dependencies, and the single most important next step."
        ),
    },
    "ask_me": {
        "label": "Ask me questions",
        "agent": "research",
        "types": ["Idea", "Task", "Project", "Goal", "AI Dump", "Requirement", "Feature",
                  "Question", "Risk", "Decision", "Code"],
        "prompt": lambda n: (
            f"Ask me the 3-5 most important questions to move “{n.title}” forward. "
            "Prefer closed questions with concrete options; never ask about anything "
            "already in the context."
        ),
    },
}

CHECKLIST_SCHEMA = {
    "type": "object",
    "title": "ChecklistItems",
    "properties": {"items": {"type": "array", "items": {"type": "string"}}},
    "required": ["items"],
}

TASK_AGENTS = AGENT_NAMES

TASK_SCHEMA = {
    "type": "object",
    "title": "ExecutableTask",
    "properties": {
        "objective": {"type": "string"},
        "required_context": {"type": "string"},
        "inputs": {"type": "array", "items": {"type": "string"}},
        "expected_output": {"type": "string"},
        "completion_criteria": {"type": "array", "items": {"type": "string"}},
        "recommended_agent": {"type": "string", "enum": TASK_AGENTS},
    },
    "required": ["objective", "expected_output", "completion_criteria"],
}


def sanitize_task(result: object) -> dict | None:
    """Validate the model's executable-task JSON. Returns None if the core
    fields are missing — nothing partial is written to the node."""
    if not isinstance(result, dict):
        return None
    objective = str(result.get("objective") or "").strip()[:500]
    expected = str(result.get("expected_output") or "").strip()[:1000]
    criteria = [
        str(c).strip()[:300]
        for c in result.get("completion_criteria") or []
        if isinstance(c, str) and c.strip()
    ][:10]
    if not objective or not expected or not criteria:
        return None
    inputs = [
        str(i).strip()[:300]
        for i in result.get("inputs") or []
        if isinstance(i, str) and i.strip()
    ][:10]
    agent = result.get("recommended_agent")
    if agent not in TASK_AGENTS:
        agent = "research"
    return {
        "objective": objective,
        "required_context": str(result.get("required_context") or "")[:1500],
        "inputs": inputs,
        "expected_output": expected,
        "completion_criteria": criteria,
        "recommended_agent": agent,
    }


def available_actions(node_type: str) -> list[dict]:
    """Actions usable on a given card type."""
    out = []
    for aid, spec in NODE_ACTIONS.items():
        allowed = spec.get("types")
        if allowed is None or node_type in allowed:
            out.append({"id": aid, "label": spec["label"]})
    return out


def run_node_action(db: Session, node: models.Node, action: str) -> tuple[str, str]:
    """Run a contextual AI action on a node. Returns (reply, agent)."""
    spec = NODE_ACTIONS.get(action)
    if not spec:
        raise ValueError(f"Unknown action '{action}'")
    allowed = spec.get("types")
    if allowed is not None and node.node_type not in allowed:
        raise ValueError(f"“{spec['label']}” is not available for {node.node_type} cards")

    provider = get_provider()
    agent = spec["agent"]
    agent_desc = get_agent(agent).description
    context = build_node_context(db, node, include_recent_chat=True)
    system = (
        f"You are {agent_desc}\n"
        "You are part of Project Alpha, an AI OS for projects. You know this card's full context "
        "— project, parent/child nodes, dependencies, decisions, prior conversation.\n\n"
        "SOURCE-AWARE CITATION RULES (PROMPT 30):\n"
        "- When the context includes ATTACHED DOCUMENTS with [Source: filename] labels, "
        "cite sources when using their information: e.g. \"According to [Source: notes.txt]…\"\n"
        "- Never fabricate citations. Only reference files that appear in ATTACHED DOCUMENTS.\n"
        "- If a file is listed as [Binary file] or [PDF document], acknowledge it exists but "
        "state you cannot read its contents.\n"
        "- If you lack source information for a claim, say: "
        "\"Source information unavailable.\"\n\n"
        f"NODE CONTEXT (already known):\n{context}"
    )

    if action == "checklist":
        try:
            result = provider.complete_json(spec["prompt"](node), CHECKLIST_SCHEMA, system)
            items = [str(i).strip()[:300] for i in result.get("items", []) if isinstance(i, str) and i.strip()]
            items = items[:15]
        except Exception:
            items = []
        if items:
            child = models.Node(
                project_id=node.project_id,
                parent_id=node.id,
                title=f"Checklist: {node.title}"[:500],
                node_type="Checklist",
                description="\n".join(f"- {i}" for i in items),
                x=node.x + 280,
                y=node.y + 120,
                meta={
                    "difficulty": "easy", "time_hours": 1, "cost_usd": 0, "risk": "low",
                    "confidence": 0.7, "agent": "planning", "checklist": items,
                    "files": [], "images": [], "links": [], "notes": "", "ai_generated": True,
                },
            )
            db.add(child)
            db.flush()
            db.add(models.Edge(
                project_id=node.project_id, source_id=node.id, target_id=child.id,
                relation="contains",
            ))
            db.commit()
            reply = (
                f"Created a Checklist card with {len(items)} items, linked to “{node.title}”.\n\n"
                + "\n".join(f"{i + 1}. {item}" for i, item in enumerate(items))
            )
            return reply, agent

    if action == "taskify":
        result = provider.complete_json(spec["prompt"](node), TASK_SCHEMA, system)
        task = sanitize_task(result)
        if not task:
            raise ValueError("The AI returned an incomplete task — try again.")
        merged = dict(node.meta or {})
        merged["task"] = task
        if task.get("recommended_agent"):
            merged["agent"] = task["recommended_agent"]
        node.meta = merged
        db.commit()
        reply = (
            f"Converted “{node.title}” into an executable task.\n\n"
            f"OBJECTIVE\n{task['objective']}\n\n"
            f"REQUIRED CONTEXT\n{task['required_context'] or '—'}\n\n"
            f"INPUTS\n"
            + ("\n".join(f"- {i}" for i in task["inputs"]) or "- none")
            + "\n\n"
            f"EXPECTED OUTPUT\n{task['expected_output']}\n\n"
            f"COMPLETION CRITERIA\n"
            + "\n".join(f"{i + 1}. {c}" for i, c in enumerate(task["completion_criteria"]))
            + "\n\n"
            f"RECOMMENDED AGENT\n{get_agent(task['recommended_agent']).description}"
        )
        return reply, agent

    prompt = spec["prompt"](node)
    messages = [
        {"role": "system", "content": system},
        {"role": "user", "content": prompt},
    ]
    reply = provider.chat(messages, temperature=0.5)
    return reply, agent


def models_enum() -> list[str]:
    from app.schemas import NODE_TYPES
    return NODE_TYPES

PLAN_SECTIONS = ["goal", "research", "requirements", "tasks", "milestones", "risks", "unknowns", "next_action"]

KNOWLEDGE_STATUSES = ["KNOWN", "UNKNOWN", "ASSUMPTION", "DECISION", "TASK"]

MAX_PLAN_NODES = 50
MAX_EXPAND_NODES = 10

PLAN_SCHEMA = {
    "type": "object",
    "title": "ProjectPlan",
    "properties": {
        "summary": {"type": "string"},
        "nodes": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "section": {"type": "string", "enum": PLAN_SECTIONS},
                    "knowledge": {"type": "string", "enum": KNOWLEDGE_STATUSES},
                    "description": {"type": "string"},
                    "difficulty": {"type": "string", "enum": ["trivial", "easy", "medium", "hard", "expert"]},
                    "time_hours": {"type": "number"},
                    "cost_usd": {"type": "number"},
                    "risk": {"type": "string", "enum": ["low", "medium", "high"]},
                    "confidence": {"type": "number"},
                },
                "required": ["title", "section", "knowledge"],
            },
        },
        "dependencies": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "from": {"type": "integer"},
                    "to": {"type": "integer"},
                    "relation": {"type": "string", "enum": ["depends_on", "blocks", "relates_to"]},
                },
                "required": ["from", "to"],
            },
        },
    },
    "required": ["nodes", "dependencies"],
}

PLAN_LABELS = {
    "goal": "Goal",
    "research": "Research",
    "requirements": "Requirements",
    "tasks": "Tasks",
    "milestones": "Milestones",
    "risks": "Risks",
    "unknowns": "Unknowns",
    "next_action": "Suggested next action",
}

# Section -> card type. The plan's structure is authoritative, not the model's pick.
SECTION_TYPES = {
    "goal": "Goal",
    "research": "Research",
    "requirements": "Requirement",
    "tasks": "Task",
    "milestones": "Milestone",
    "risks": "Risk",
    "unknowns": "Question",
    "next_action": "Task",
}

MAX_CLARIFY_QUESTIONS = 4

CLARIFY_SCHEMA = {
    "type": "object",
    "title": "ClarifyQuestions",
    "properties": {
        "questions": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "question": {"type": "string"},
                    "options": {"type": "array", "items": {"type": "string"}},
                },
                "required": ["question"],
            },
        }
    },
    "required": ["questions"],
}

DIFFICULTIES = {"trivial", "easy", "medium", "hard", "expert"}
RISK_LEVELS = {"low", "medium", "high"}


class PlanValidationError(ValueError):
    """The model's output violated the strict project-plan schema."""


def _clamp_number(value: object, lo: float, hi: float, default: float) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return default
    return max(lo, min(hi, float(value)))


def validate_plan_result(result: object) -> dict:
    """Strictly validate and sanitize the model's project-plan JSON.

    Raises PlanValidationError on any structural violation — nothing is
    written to the database from unvalidated model output. Field-level values
    that are missing or out of range are deterministically coerced to safe
    defaults.
    """
    if not isinstance(result, dict):
        raise PlanValidationError("response is not a JSON object")

    raw_nodes = result.get("nodes")
    if not isinstance(raw_nodes, list) or not raw_nodes:
        raise PlanValidationError("'nodes' is missing or empty")

    nodes: list[dict] = []
    for i, raw in enumerate(raw_nodes[:MAX_PLAN_NODES]):
        if not isinstance(raw, dict):
            raise PlanValidationError(f"node {i}: expected an object, got {type(raw).__name__}")
        title = raw.get("title")
        if not isinstance(title, str) or not title.strip():
            raise PlanValidationError(f"node {i}: missing or empty title")
        section = raw.get("section")
        if section not in PLAN_SECTIONS:
            raise PlanValidationError(f"node {i}: unknown section {section!r} (allowed: {', '.join(PLAN_SECTIONS)})")
        knowledge = raw.get("knowledge")
        if knowledge not in KNOWLEDGE_STATUSES:
            raise PlanValidationError(f"node {i}: unknown knowledge {knowledge!r} (allowed: {', '.join(KNOWLEDGE_STATUSES)})")
        nodes.append({
            "title": title.strip()[:500],
            "section": section,
            "knowledge": knowledge,
            "description": str(raw.get("description") or "")[:2000],
            "difficulty": raw.get("difficulty") if raw.get("difficulty") in DIFFICULTIES else "medium",
            "time_hours": _clamp_number(raw.get("time_hours"), 0, 100_000, 4),
            "cost_usd": _clamp_number(raw.get("cost_usd"), 0, 10**9, 0),
            "risk": raw.get("risk") if raw.get("risk") in RISK_LEVELS else "low",
            "confidence": _clamp_number(raw.get("confidence"), 0.0, 1.0, 0.6),
        })

    sections: dict[str, list[int]] = {}
    for i, node in enumerate(nodes):
        sections.setdefault(node["section"], []).append(i)
    goal_count = len(sections.get("goal", []))
    if goal_count != 1:
        raise PlanValidationError(f"expected exactly 1 goal, got {goal_count}")
    next_count = len(sections.get("next_action", []))
    if next_count != 1:
        raise PlanValidationError(f"expected exactly 1 suggested next action, got {next_count}")

    raw_deps = result.get("dependencies")
    if not isinstance(raw_deps, list):
        raise PlanValidationError("'dependencies' must be a list")
    count = len(nodes)
    seen: set[tuple[int, int, str]] = set()
    deps: list[dict] = []
    for i, raw in enumerate(raw_deps):
        if not isinstance(raw, dict):
            raise PlanValidationError(f"dependency {i}: expected an object")
        f, t = raw.get("from"), raw.get("to")
        if isinstance(f, bool) or not isinstance(f, int):
            raise PlanValidationError(f"dependency {i}: 'from' must be an integer")
        if isinstance(t, bool) or not isinstance(t, int):
            raise PlanValidationError(f"dependency {i}: 'to' must be an integer")
        if not (0 <= f < count and 0 <= t < count):
            raise PlanValidationError(f"dependency {i}: index out of range (0..{count - 1})")
        if f == t:
            raise PlanValidationError(f"dependency {i}: node {f} cannot depend on itself")
        relation = raw.get("relation", "depends_on")
        if relation is not None and relation not in RELATIONS:
            raise PlanValidationError(f"dependency {i}: unknown relation {relation!r} (allowed: {', '.join(RELATIONS)})")
        key = (f, t, relation)
        if key in seen:
            raise PlanValidationError(f"dependency {i}: duplicate edge {f} -> {t} ({relation})")
        seen.add(key)
        deps.append({"from": f, "to": t, "relation": relation})

    summary = result.get("summary")
    summary = str(summary).strip()[:500] if isinstance(summary, str) else "Project plan generated."

    return {
        "summary": summary,
        "nodes": nodes,
        "dependencies": deps,
        "sections": sections,
    }


def plan_skeleton(nodes: list[dict], deps: list[dict]) -> list[dict]:
    """Deterministic fallback edges so the plan always reads left to right:
    goal -> research -> requirements -> tasks -> milestones -> next action.
    Existing model edges win; skeletons are deduped against them."""
    idx: dict[str, list[int]] = {}
    for i, node in enumerate(nodes):
        idx.setdefault(node["section"], []).append(i)
    existing = {(d["from"], d["to"], d["relation"]) for d in deps}
    out: list[dict] = []

    def add(f: int, t: int, relation: str = "depends_on") -> None:
        key = (f, t, relation)
        if key in existing or key in {(o["from"], o["to"], o["relation"]) for o in out}:
            return
        out.append({"from": f, "to": t, "relation": relation})

    g = idx.get("goal", [])
    r = idx.get("research", [])
    rq = idx.get("requirements", [])
    t = idx.get("tasks", [])
    m = idx.get("milestones", [])
    nxt = idx.get("next_action", [])

    if g:
        if r:
            add(g[0], r[0])
        elif rq:
            add(g[0], rq[0])
        elif t:
            add(g[0], t[0])
    for i in range(1, len(r)):
        add(r[i - 1], r[i])
    if r and rq:
        add(r[-1], rq[0])
    if rq and t:
        add(rq[0], t[0])
    for i in range(1, len(m)):
        add(m[i - 1], m[i])
    if t and m:
        add(t[0], m[0])
    if t and nxt:
        add(t[0], nxt[0])
    return out

EXPAND_SCHEMA = {
    "type": "object",
    "title": "ExpandPlan",
    "properties": {
        "nodes": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "type": {"type": "string", "enum": models_enum()},
                    "description": {"type": "string"},
                    "difficulty": {"type": "string", "enum": ["trivial", "easy", "medium", "hard", "expert"]},
                    "time_hours": {"type": "number"},
                    "cost_usd": {"type": "number"},
                    "risk": {"type": "string", "enum": ["low", "medium", "high"]},
                    "confidence": {"type": "number"},
                    "agent": {"type": "string"},
                },
                "required": ["title", "type"],
            },
        },
        "dependencies": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"from": {"type": "integer"}, "to": {"type": "integer"}},
                "required": ["from", "to"],
            },
        },
    },
    "required": ["nodes"],
}

SUGGESTIONS_SCHEMA = {
    "type": "object",
    "title": "Suggestions",
    "properties": {"suggestions": {"type": "array", "items": {"type": "string"}}},
    "required": ["suggestions"],
}

DUMP_SCHEMA = {
    "type": "object",
    "title": "AutonomousDump",
    "properties": {
        "summary": {"type": "string"},
        "nodes": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "type": {"type": "string", "enum": models_enum()},
                    "description": {"type": "string"},
                    "difficulty": {"type": "string", "enum": ["trivial", "easy", "medium", "hard", "expert"]},
                    "time_hours": {"type": "number"},
                    "cost_usd": {"type": "number"},
                    "risk": {"type": "string", "enum": ["low", "medium", "high"]},
                    "confidence": {"type": "number"},
                    "agent": {"type": "string"},
                },
                "required": ["title", "type"],
            },
        },
        "dependencies": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "from": {"type": "integer"},
                    "to": {"type": "integer"},
                    "relation": {"type": "string", "enum": ["depends_on", "blocks", "relates_to"]},
                },
                "required": ["from", "to"],
            },
        },
    },
    "required": ["nodes"],
}


# ---------------------------------------------------------------- brain dump

def process_clarify(db: Session, project_id: str, text: str) -> dict:
    """Ask the minimum number of clarifying questions needed to plan the dump."""
    project = db.get(models.Project, project_id)
    if not project:
        raise ValueError("Project not found")

    provider = get_provider()
    prompt = (
        "You are the requirements interviewer for Project Alpha, an AI project OS.\n"
        "The user wants to plan a project, but some essential details are missing.\n"
        "Ask the MINIMUM number of clarifying questions needed to plan it well (1-4).\n"
        "- Only ask about information that is genuinely missing or ambiguous.\n"
        "- Never ask about anything already stated in the dump.\n"
        "- Prefer closed questions with concrete answer options (budget ranges, yes/no).\n"
        "- Keep each question short, concrete, and non-overlapping.\n"
        "- If nothing essential is missing, return an empty list.\n\n"
        f"PROJECT: {project.name}\n\n"
        f"RAW TEXT:\n{text}\n\n"
        "Return strict JSON."
    )
    result = provider.complete_json(prompt, CLARIFY_SCHEMA)
    raw = result.get("questions") if isinstance(result, dict) else None
    if not isinstance(raw, list):
        return {"questions": []}

    questions = []
    seen: set[str] = set()
    for q in raw:
        if not isinstance(q, dict):
            continue
        qtext = q.get("question")
        if not isinstance(qtext, str) or not qtext.strip():
            continue
        key = qtext.strip().lower()[:120]
        if key in seen:
            continue
        seen.add(key)
        options = q.get("options")
        if not isinstance(options, list):
            options = []
        opts = [str(o).strip()[:80] for o in options if isinstance(o, str) and o.strip()]
        questions.append({"text": qtext.strip()[:200], "options": opts[:6]})
        if len(questions) >= MAX_CLARIFY_QUESTIONS:
            break
    return {"questions": questions}


def process_plan(db: Session, project_id: str, text: str, answers: list[dict] | None = None) -> dict:
    """Turn a clarified brain dump into a complete project plan graph."""
    project = db.get(models.Project, project_id)
    if not project:
        raise ValueError("Project not found")

    provider = get_provider()
    answer_block = ""
    if answers:
        lines = "\n".join(
            f"- Q: {a.get('question', '')}\n  A: {a.get('answer', '')}"
            for a in answers if isinstance(a, dict) and a.get("answer")
        )
        if lines:
            answer_block = f"CLARIFYING ANSWERS (treat as stated facts):\n{lines}\n\n"
    prompt = (
        "You are the planning engine for Project Alpha, an AI project OS.\n"
        "Turn the user's clarified dump into a COMPLETE project plan. Every item "
        "becomes one card. The plan must contain exactly these sections:\n"
        "- goal: exactly ONE card stating the single primary goal\n"
        "- research: cards for topics that must be investigated before building\n"
        "- requirements: cards for concrete constraints, features, and specs "
        "(each explicit choice, preference, or 'must have' becomes a requirement)\n"
        "- tasks: concrete, actionable work items\n"
        "- milestones: 2-5 meaningful checkpoints for the plan\n"
        "- risks: things that could go wrong or block progress\n"
        "- unknowns: open questions that still need answers\n"
        "- next_action: EXACTLY ONE card — the single highest-value first step, "
        "phrased as an actionable task title\n"
        "For EVERY card, explicitly label its knowledge status in 'knowledge':\n"
        "- KNOWN: stated by the user or a certain fact\n"
        "- UNKNOWN: genuinely not known yet; must be found out\n"
        "- ASSUMPTION: assumed because the user did not specify\n"
        "- DECISION: a choice that must be made (state the options in the description)\n"
        "- TASK: an action item (used for task and next_action cards)\n"
        "- Be honest: dump text rarely states everything — most estimates are ASSUMPTION.\n"
        "- Estimate difficulty, time (hours), cost (USD), risk, confidence (0-1) per card.\n"
        "- Link cards with dependencies (indexes into the nodes array): goal -> "
        "research -> requirements -> tasks -> milestones, and first task -> next action.\n"
        "- Keep node titles short and concrete.\n"
        "- If CLARIFYING ANSWERS are provided, use them as stated facts (KNOWN).\n\n"
        f"PROJECT: {project.name}\n\n"
        f"{answer_block}"
        f"RAW TEXT:\n{text}\n\n"
        "Return strict JSON."
    )
    result = provider.complete_json(prompt, PLAN_SCHEMA)
    result = validate_plan_result(result)

    nodes = result["nodes"]
    deps = result["dependencies"] + plan_skeleton(result["nodes"], result["dependencies"])

    created = []
    created_edge_rows: list[models.Edge] = []
    if nodes:
        x0, y0 = 0, 0
        cols = 5
        try:
            for i, spec in enumerate(nodes):
                node_type = SECTION_TYPES[spec["section"]]
                meta = {
                    "difficulty": spec["difficulty"],
                    "time_hours": spec["time_hours"],
                    "cost_usd": spec["cost_usd"],
                    "risk": spec["risk"],
                    "confidence": spec["confidence"],
                    "agent": default_agent(node_type),
                    "role": spec["section"],
                    "knowledge": spec["knowledge"],
                    "next_action": spec["section"] == "next_action",
                    "files": [], "images": [], "links": [], "notes": "",
                }
                node = models.Node(
                    project_id=project_id,
                    title=spec["title"],
                    node_type=node_type,
                    description=spec["description"],
                    x=x0 + (i % cols) * 280,
                    y=y0 + (i // cols) * 240,
                    meta=meta,
                )
                db.add(node)
                db.flush()
                created.append(node)

            for d in deps:
                edge = models.Edge(
                    project_id=project_id,
                    source_id=created[d["from"]].id,
                    target_id=created[d["to"]].id,
                    relation=d["relation"],
                )
                db.add(edge)
                db.flush()
                created_edge_rows.append(edge)

            db.commit()
        except Exception:
            db.rollback()
            raise

    next_action_title = ""
    for i, spec in enumerate(nodes):
        if spec["section"] == "next_action":
            next_action_title = spec["title"]
            break

    # durable project memory: distill decisions, requirements, and constraints
    # from the dump (PROMPT 19) — never store the raw dump as memory
    try:
        mem_service.extract_turn_memories(db, project_id, None, text, result["summary"])
    except Exception:
        pass

    return {
        "summary": result["summary"],
        "created_nodes": len(created),
        "created_edges": len(deps),
        "sections": result["sections"],
        "next_action_title": next_action_title,
        "nodes": [models.NodeSerializer.dump(n) for n in created],
        "edges": [models.NodeSerializer.edge(e) for e in created_edge_rows],
    }


def default_agent(node_type: str) -> str:
    return {
        "Task": "planning", "Idea": "research", "Research": "research",
        "Requirement": "research", "Code": "coding", "Bug": "debugging",
        "Document": "documentation", "Prompt": "writing", "Feature": "coding",
    }.get(node_type, "research")


# ---------------------------------------------------------------- expand

def _normalize_title(title: str) -> set[str]:
    toks = {w for w in re.sub(r"[^a-z0-9 ]", " ", title.lower()).split() if len(w) >= 2}
    if not toks:
        toks = {title.lower().strip()}
    return toks


def _overlaps(a: set[str], b: set[str]) -> bool:
    """True when two card titles cover the same topic (token-overlap heuristic)."""
    if not a or not b:
        return False
    inter = len(a & b)
    return inter >= 1 and inter / min(len(a), len(b)) >= 0.7


def _expand_context(db: Session, node: models.Node) -> str:
    """Everything the expand AI needs to avoid duplicates: existing children,
    siblings, and the rest of the project graph."""
    lines = [
        f"TITLE: {node.title}",
        f"TYPE: {node.node_type}",
        f"DESCRIPTION: {node.description or 'none'}",
    ]
    children = db.query(models.Node).filter(models.Node.parent_id == node.id).all()
    if children:
        lines.append("EXISTING CHILDREN OF THIS CARD (do not recreate any of these):")
        for c in children:
            lines.append(f"- [{c.node_type}] {c.title}")
    siblings = (
        db.query(models.Node)
        .filter(models.Node.parent_id == node.parent_id, models.Node.id != node.id)
        .all()
    )
    if siblings:
        lines.append("SIBLING CARDS (do not duplicate):")
        for s in siblings[:15]:
            lines.append(f"- [{s.node_type}] {s.title}")
    project_nodes = (
        db.query(models.Node).filter(models.Node.project_id == node.project_id).all()
    )
    if project_nodes:
        shown = project_nodes[:40]
        lines.append("ALL CARDS ALREADY IN THE PROJECT (never create a card that duplicates one of these):")
        for n in shown:
            lines.append(f"- [{n.node_type}] {n.title}")
        if len(project_nodes) > 40:
            lines.append(f"- …and {len(project_nodes) - 40} more cards exist")
    return "\n".join(lines)


def expand_node(db: Session, node: models.Node) -> dict:
    provider = get_provider()
    prompt = (
        "You are the planning engine of Project Alpha. Break the given card into its component "
        "areas (4-10 child cards). For a build card these are its subsystems — e.g. for "
        "'Build Raspberry Pi music player': Hardware, Software, UI, Audio, Storage, "
        "Controls, Power, Enclosure, Testing. For other cards, decompose into the "
        "distinct workstreams needed to finish it.\n"
        "RULES:\n"
        "- Each child must be a distinct area; never create two children covering the same thing.\n"
        "- The project graph below already contains cards. NEVER create a card that duplicates "
        "an existing one — if an area is already covered, skip it entirely.\n"
        "- Order children by dependency: index 0 first. Keep titles short and concrete.\n\n"
        f"{_expand_context(db, node)}\n"
        "Return strict JSON."
    )
    result = provider.complete_json(prompt, EXPAND_SCHEMA)

    # dedupe against the existing graph (and within the generated set).
    # The node being expanded itself is excluded — generated children may
    # legitimately reuse its words (e.g. "Raspberry Pi: Power").
    existing_titles = [
        n.title for n in db.query(models.Node)
        .filter(models.Node.project_id == node.project_id, models.Node.id != node.id)
        .all()
    ]
    raw_specs = result.get("nodes", [])
    raw_deps = result.get("dependencies", [])
    index_map: dict[int, int] = {}
    specs: list[dict] = []
    seen: set[frozenset[str]] = set()
    for i, spec in enumerate(raw_specs[:MAX_EXPAND_NODES]):
        toks = _normalize_title(str(spec.get("title", "")))
        if not toks:
            continue
        if any(_overlaps(toks, _normalize_title(t)) for t in existing_titles):
            continue  # already covered by an existing card
        key = frozenset(toks)
        if key in seen:
            continue  # duplicate within this expansion
        seen.add(key)
        index_map[i] = len(specs)
        specs.append(spec)
    deps = [
        {"from": index_map[d["from"]], "to": index_map[d["to"]]}
        for d in raw_deps
        if d.get("from") in index_map and d.get("to") in index_map
        and index_map[d["from"]] != index_map[d["to"]]
    ]
    created = []
    try:
        for i, spec in enumerate(specs):
            meta = {
                "difficulty": spec.get("difficulty", "medium"),
                "time_hours": spec.get("time_hours", 2),
                "cost_usd": spec.get("cost_usd", 0),
                "risk": spec.get("risk", "low"),
                "confidence": spec.get("confidence", 0.6),
                "agent": spec.get("agent") or default_agent(spec.get("type", "Task")),
                "files": [], "images": [], "links": [], "notes": "",
            }
            child = models.Node(
                project_id=node.project_id,
                parent_id=node.id,
                title=spec.get("title", "Untitled")[:500],
                node_type=spec.get("type", "Task"),
                description=spec.get("description", ""),
                x=node.x + (i % 2) * 300 + 260,
                y=node.y + (i // 2) * 220 + 120,
                meta=meta,
            )
            db.add(child)
            db.flush()
            created.append(child)

        for d in deps:
            f, t = d.get("from"), d.get("to")
            if f is None or t is None or f >= len(created) or t >= len(created) or f == t:
                continue
            db.add(models.Edge(
                project_id=node.project_id,
                source_id=created[f].id,
                target_id=created[t].id,
                relation="depends_on",
            ))

        # plan completion requires children: parent contains children
        for child in created:
            db.add(models.Edge(
                project_id=node.project_id,
                source_id=node.id,
                target_id=child.id,
                relation="contains",
            ))

        db.commit()
    except Exception:
        db.rollback()
        raise

    return {
        "created_nodes": len(created),
        "created_edges": len(created) + len(deps),
        "nodes": [models.NodeSerializer.dump(n) for n in created],
        "edges": [],
    }


# ---------------------------------------------------------------- autonomous dump

def autonomous_dump(db: Session, node: models.Node, text: str) -> dict:
    """Autonomous AI Dump node: expands a node into a mapped idea space."""
    provider = get_provider()
    raw = text.strip() or (node.description or "").strip() or "Expand this idea into its component parts."
    prompt = (
        "You are the autonomous ideation engine of Project Alpha. Map out the idea space of "
        "the given node into 4-10 structured sub-cards. Capture sub-ideas, concrete "
        "next actions, considerations, decision points, risks, and open questions. "
        "Every card must be concrete and individually useful. Add a clear 1-2 sentence "
        "summary of the map.\n"
        f"NODE TITLE: {node.title}\n"
        f"NODE DESCRIPTION: {node.description or 'none'}\n"
        f"RAW THOUGHTS:\n{raw}\n\n"
        "Return strict JSON."
    )
    result = provider.complete_json(prompt, DUMP_SCHEMA)

    specs = result.get("nodes", [])
    deps = result.get("dependencies", [])
    created = []
    cols = 4
    try:
        for i, spec in enumerate(specs):
            meta = {
                "difficulty": spec.get("difficulty", "medium"),
                "time_hours": spec.get("time_hours", 1),
                "cost_usd": spec.get("cost_usd", 0),
                "risk": spec.get("risk", "low"),
                "confidence": spec.get("confidence", 0.6),
                "agent": spec.get("agent") or default_agent(spec.get("type", "Task")),
                "files": [], "images": [], "links": [], "notes": "",
                "ai_generated": True,
            }
            child = models.Node(
                project_id=node.project_id,
                parent_id=node.id,
                title=spec.get("title", "Untitled")[:500],
                node_type=spec.get("type", "Task"),
                description=spec.get("description", ""),
                x=node.x + 280 + (i % cols) * 280,
                y=node.y + (i // cols) * 230,
                meta=meta,
            )
            db.add(child)
            db.flush()
            created.append(child)

        for d in deps:
            f, t = d.get("from"), d.get("to")
            if f is None or t is None or f >= len(created) or t >= len(created) or f == t:
                continue
            db.add(models.Edge(
                project_id=node.project_id,
                source_id=created[f].id,
                target_id=created[t].id,
                relation=d.get("relation", "depends_on"),
            ))

        for child in created:
            db.add(models.Edge(
                project_id=node.project_id,
                source_id=node.id,
                target_id=child.id,
                relation="contains",
            ))

        db.commit()
    except Exception:
        db.rollback()
        raise

    # autonomous memory: the AI remembers what it mapped
    if created:
        mem_service.add_memory(
            db, "node",
            f"AI mapped “{node.title}” into {len(created)} sub-cards.",
            node.project_id, node.id, kind="learning",
        )

    return {
        "summary": result.get("summary", "AI dump complete."),
        "created_nodes": len(created),
        "created_edges": len(created) + len(deps),
        "nodes": [models.NodeSerializer.dump(n) for n in created],
        "edges": [],
    }


# ---------------------------------------------------------------- context & chat

# Context-retrieval caps (PROMPT 20): only relevant context reaches the AI,
# in priority order, and every section is bounded so token usage stays low.
MAX_CONTEXT_CHARS = 4000
MAX_PARENTS = 3
MAX_DEPENDENCIES = 6
MAX_BLOCKED = 4
MAX_REQUIREMENTS = 6
MAX_MEMORIES = 5
MAX_CHILDREN = 3
MAX_FILES = 4
MAX_LINKS = 4
MAX_CHAT_TURNS = 14


def build_node_context(db: Session, node: models.Node, include_recent_chat: bool = False) -> str:
    """Retrieve ONLY the context relevant to this node, in priority order:
    1. current node → 2. parents → 3. dependencies → 4. project requirements →
    5. relevant memories → 6. relevant files → 7. recent conversation.

    Everything is capped; the whole project graph is never dumped into a
    request (PROMPT 20 — low token usage is critical for cost/perf)."""
    from app.services.graph import dependencies_of

    lines: list[str] = [f"## Node: {node.title}"]
    lines.append(f"- Project: {node.project.name} | Type: {node.node_type} | Status: {node.status}")

    # 1. current node
    if node.description:
        lines.append(f"- Description: {node.description[:250]}")
    meta = node.meta or {}
    task = meta.get("task")
    if isinstance(task, dict) and str(task.get("objective") or "").strip() and task.get("completion_criteria"):
        lines.append("- Actionable task spec:")
        lines.append(f"  * Objective: {task['objective'][:200]}")
        if task.get("required_context"):
            lines.append(f"  * Context: {str(task['required_context'])[:200]}")
        if task.get("inputs"):
            lines.append(f"  * Inputs: {', '.join(str(i)[:120] for i in task['inputs'][:4])}")
        lines.append(f"  * Output: {task['expected_output'][:200]}")
        lines.append("  * Done when: " + "; ".join(str(c)[:120] for c in task["completion_criteria"][:4]))
        if task.get("recommended_agent"):
            lines.append(f"  * Agent: {task['recommended_agent']}")
    elif node.node_type in ("Idea", "AI Dump"):
        lines.append("- Still an IDEA — no executable task spec; do not treat it as a task.")
    if meta.get("agent"):
        lines.append(f"- Agent: {meta['agent']}")
    if meta.get("difficulty"):
        lines.append(
            f"- Estimates: {meta['difficulty']}, {meta.get('time_hours')}h, "
            f"${meta.get('cost_usd', 0)}, risk={meta.get('risk')}"
        )
    if meta.get("prompt"):
        lines.append(f"- Execution prompt: {meta['prompt'][:200]}")
    if meta.get("notes"):
        lines.append(f"- Notes: {meta['notes'][:200]}")

    children = (
        db.query(models.Node)
        .filter(models.Node.parent_id == node.id)
        .order_by(models.Node.created_at)
        .all()
    )
    if children:
        shown = ", ".join(f"{c.title} ({c.status})" for c in children[:MAX_CHILDREN])
        extra = len(children) - MAX_CHILDREN
        lines.append(f"- Sub-cards: {shown}{f' +{extra} more' if extra > 0 else ''}")

    # 2. parent chain (shallow — parents are the next most relevant context)
    parent = db.get(models.Node, node.parent_id) if node.parent_id else None
    for _ in range(MAX_PARENTS):
        if not parent:
            break
        lines.append(f"- Parent: {parent.title} [{parent.node_type}] ({parent.status})")
        parent = db.get(models.Node, parent.parent_id) if parent.parent_id else None

    # 3. dependencies (direct only, capped)
    deps = dependencies_of(db, node.id)
    dep_list = sorted(deps["depends_on"], key=lambda n: n.title)[:MAX_DEPENDENCIES]
    if dep_list:
        lines.append("- Depends on: " + ", ".join(f"{n.title} ({n.status})" for n in dep_list))
    block_list = sorted(deps["blocks"], key=lambda n: n.title)[:MAX_BLOCKED]
    if block_list:
        lines.append("- Blocks: " + ", ".join(n.title for n in block_list))

    # 4. project requirements (capped — the whole project is never listed)
    reqs = (
        db.query(models.Node)
        .filter(
            models.Node.project_id == node.project_id,
            models.Node.id != node.id,
            models.Node.node_type.in_(["Requirement", "Checklist", "Goal"]),
        )
        .order_by(models.Node.created_at)
        .limit(MAX_REQUIREMENTS)
        .all()
    )
    if reqs:
        lines.append("- Project requirements:")
        for r in reqs:
            line = f"  * [{r.node_type}] {r.title}"
            if r.description:
                line += f" — {r.description[:100]}"
            lines.append(line)

    # 5. relevant project memories (semantic search on this node's topic)
    query = f"{node.title} {node.description[:200]}" if node.description else node.title
    mems = mem_service.search_memories(db, query, node.project_id, node.id, top_k=MAX_MEMORIES)
    if mems:
        lines.append("- Relevant memories:")
        for m in mems:
            lines.append(f"  * [{m.kind}] {m.content[:200]}")

    # 6. attached documents with source-aware content (PROMPT 30)
    att_block = attachment_content.format_attachments_for_context(db, node.id, max_files=MAX_FILES)
    if att_block:
        lines.append(att_block)
    # Also include legacy meta files/links/images that predate the attachment system
    if meta.get("files"):
        legacy_files = [str(f) for f in meta["files"][:MAX_FILES] if not str(f).startswith("/api/")]
        if legacy_files:
            lines.append(f"- Legacy files (no content available): {', '.join(legacy_files)}")
    if meta.get("links"):
        legacy_links = [str(l) for l in meta["links"][:MAX_LINKS]]
        if legacy_links:
            lines.append(f"- Links: {', '.join(legacy_links)}")
    if meta.get("images"):
        legacy_images = [str(i) for i in meta["images"][:2] if not str(i).startswith("/api/")]
        if legacy_images:
            lines.append(f"- Images: {', '.join(legacy_images)}")

    # 7. older conversations — lowest priority, compact excerpt only
    if include_recent_chat:
        recent = (
            db.query(models.ChatMessage)
            .filter(models.ChatMessage.node_id == node.id)
            .order_by(models.ChatMessage.created_at.desc())
            .limit(6)
            .all()
        )
        if recent:
            lines.append("- Recent chat:")
            for m in recent[-3:]:
                role = "user" if m.role == "user" else "assistant"
                lines.append(f"  * {role}: {m.content[:150]}")

    return "\n".join(lines)[:MAX_CONTEXT_CHARS]


def node_chat(db: Session, node: models.Node, message: str, history: list[dict]) -> tuple[str, str]:
    provider = get_provider()
    agent = (node.meta or {}).get("agent", "research")
    agent_desc = get_agent(agent).description
    context = build_node_context(db, node)

    system = (
        f"You are {agent_desc}\n"
        "You are part of Project Alpha, an AI OS for projects. You already know this node's "
        "full context — project, parent/child nodes, dependencies, decisions, and "
        "prior conversation. Never ask the user to repeat anything already known. "
        "Answer specifically about this node — directly, concretely, and as an expert teammate.\n\n"
        "SOURCE-AWARE CITATION RULES (PROMPT 30):\n"
        "- When the context below includes ATTACHED DOCUMENTS with [Source: filename] labels, "
        "cite sources when you use their information: e.g. \"According to [Source: notes.txt]…\"\n"
        "- Never fabricate citations. Only reference files that appear in the ATTACHED DOCUMENTS section.\n"
        "- If a file is listed as [Binary file] or [PDF document], acknowledge it exists but state "
        "you cannot read its contents.\n"
        "- If the user asks about information NOT found in any attached file or the context provided, "
        "say explicitly: \"Source information unavailable — this is not in any attached document.\"\n\n"
        f"NODE CONTEXT (already known, no need to restate):\n{context}"
    )

    # Prior conversation for this node, straight from the database — the user
    # should never have to re-explain the project or this card. Client-supplied
    # turns that the DB already has are deduped, so nothing is repeated.
    prior = (
        db.query(models.ChatMessage)
        .filter(models.ChatMessage.node_id == node.id)
        .order_by(models.ChatMessage.created_at)
        .all()
    )
    seen: set[tuple[str, str]] = set()
    prior_turns: list[dict] = []
    for m in prior:
        role = "assistant" if m.role == "assistant" else "user"
        seen.add((role, m.content))
        prior_turns.append({"role": role, "content": m.content})
    client_turns = [
        {"role": "assistant" if h.get("role") == "assistant" else "user", "content": h.get("content", "")}
        for h in history
        if (h.get("role", "user"), h.get("content", "")) not in seen
    ]

    messages = [{"role": "system", "content": system}]
    messages.extend((prior_turns + client_turns)[-MAX_CHAT_TURNS:])
    messages.append({"role": "user", "content": message})

    reply = provider.chat(messages)
    return reply, agent


def project_chat(db: Session, project: models.Project, message: str, history: list[dict]) -> tuple[str, str]:
    provider = get_provider()
    nodes = db.query(models.Node).filter(models.Node.project_id == project.id).all()

    # Compact, relevant snapshot (PROMPT 20) — never the whole 40-card dump.
    by_status: dict[str, int] = {}
    for n in nodes:
        by_status[n.status] = by_status.get(n.status, 0) + 1
    status_line = " | ".join(
        f"{s}: {by_status.get(s, 0)}" for s in ["todo", "in_progress", "review", "blocked", "done"]
    )

    def pick(pred, limit):
        return [n for n in nodes if pred(n)][:limit]

    lines = [f"Graph: {len(nodes)} cards ({status_line})"]
    milestones = pick(lambda n: n.node_type == "Milestone", 5)
    if milestones:
        lines.append("Milestones: " + ", ".join(f"{m.title} ({m.status})" for m in milestones))
    in_progress = pick(lambda n: n.status == "in_progress", 5)
    if in_progress:
        lines.append("In progress: " + ", ".join(f"[{n.node_type}] {n.title}" for n in in_progress))
    ready = pick(lambda n: n.status == "todo", 4)
    if ready:
        lines.append("Next candidates (todo): " + ", ".join(f"[{n.node_type}] {n.title}" for n in ready))
    reqs = pick(lambda n: n.node_type in ("Requirement", "Checklist", "Goal"), 4)
    if reqs:
        lines.append("Key requirements: " + ", ".join(n.title for n in reqs))

    mems = mem_service.search_memories(db, message, project.id, top_k=4)
    mem_lines = "\n".join(f"  * [{m.kind}] {m.content[:200]}" for m in mems)

    # Source-aware: list attached documents across the project (PROMPT 30)
    att_nodes = (
        db.query(models.Node)
        .filter(models.Node.project_id == project.id)
        .all()
    )
    att_lines: list[str] = []
    for n in att_nodes:
        nmeta = n.meta or {}
        nfiles = nmeta.get("files") or []
        nimages = nmeta.get("images") or []
        nlinks = nmeta.get("links") or []
        # Also check for actual Attachment records
        att_count = db.query(models.Attachment).filter(models.Attachment.node_id == n.id).count()
        if nfiles or nimages or nlinks or att_count > 0:
            sources = []
            for f in nfiles[:2]:
                sources.append(str(f))
            for l in nlinks[:2]:
                sources.append(str(l))
            if att_count > 0:
                atts = db.query(models.Attachment).filter(models.Attachment.node_id == n.id).all()
                for a in atts[:3]:
                    sources.append(a.filename)
            if sources:
                att_lines.append(f"  * [{n.title}]: {', '.join(sources[:4])}")
    att_block = ""
    if att_lines:
        att_block = (
            "ATTACHED DOCUMENTS IN PROJECT:\n"
            + "\n".join(att_lines)
            + "\n\nWhen citing these files, use [Source: filename] format.\n"
        )

    system = (
        "You are Project Alpha, an AI operating system for projects. You have knowledge of "
        "the project's graph and priorities. Advise on priorities, dependencies, "
        "blockers, and next actions. Be direct and concrete.\n\n"
        "SOURCE-AWARE CITATION RULES (PROMPT 30):\n"
        "- If any attached documents appear in the context, cite them using [Source: filename] "
        "when you reference their information.\n"
        "- Never fabricate citations. Only reference files that actually appear in the context.\n"
        "- If the user asks about information not found in any provided context, "
        "say explicitly: \"Source information unavailable — this is not in any attached document.\"\n\n"
        f"PROJECT: {project.name}\n{project.description[:200] or ''}\n"
        f"CURRENT STATE:\n" + "\n".join(lines) + "\n"
        f"{att_block}"
        f"RELEVANT MEMORIES:\n{mem_lines}"
    )
    messages = [{"role": "system", "content": system}]
    for h in history[-12:]:
        role = "assistant" if h.get("role") == "assistant" else "user"
        messages.append({"role": role, "content": h.get("content", "")})
    messages.append({"role": "user", "content": message})

    reply = provider.chat(messages)
    return reply, "project"


def suggest_improvements(db: Session, project_id: str) -> list[str]:
    project = db.get(models.Project, project_id)
    if not project:
        return []
    nodes = db.query(models.Node).filter(models.Node.project_id == project_id).all()
    if not nodes:
        return ["Add your first card with the Brain Dump button."]

    provider = get_provider()
    graph_lines = "\n".join(f"- [{n.node_type}] {n.title} ({n.status})" for n in nodes[:30])

    # Source-aware: list attached documents (PROMPT 30)
    att_summary: list[str] = []
    for n in nodes[:20]:
        nmeta = n.meta or {}
        nfiles = nmeta.get("files") or []
        nlinks = nmeta.get("links") or []
        att_count = db.query(models.Attachment).filter(models.Attachment.node_id == n.id).count()
        if nfiles or nlinks or att_count > 0:
            sources = [str(f) for f in nfiles[:2]] + [str(l) for l in nlinks[:2]]
            if att_count > 0:
                atts = db.query(models.Attachment).filter(models.Attachment.node_id == n.id).all()
                sources.extend(a.filename for a in atts[:2])
            if sources:
                att_summary.append(f"- [{n.title}] has: {', '.join(sources[:3])}")
    att_note = ""
    if att_summary:
        att_note = (
            "\nATTACHED FILES IN PROJECT:\n" + "\n".join(att_summary)
            + "\nReference these files in suggestions where relevant using [Source: filename].\n"
        )

    prompt = (
        "Review this project graph and return concise, high-value suggestions: "
        "missing tasks, architecture improvements, potential bugs, cost reductions, "
        "faster approaches, or duplicate work. Max 5 suggestions, one line each.\n"
        "SOURCE-AWARE: If you reference an attached file in a suggestion, "
        "cite it as [Source: filename]. Never fabricate file references.\n\n"
        f"PROJECT: {project.name}\nGRAPH:\n{graph_lines}\n{att_note}"
    )
    result = provider.complete_json(prompt, SUGGESTIONS_SCHEMA)
    return result.get("suggestions", [])[:6]


# ---------- Next Best Action (PROMPT 34) ----------

NEXT_ACTION_SCHEMA = {
    "type": "object",
    "title": "NextAction",
    "properties": {
        "node_id": {"type": "string", "description": "ID of the recommended card"},
        "title": {"type": "string", "description": "Title of the recommended card"},
        "reason": {"type": "string", "description": "1-2 sentence explanation of why this is the best next action"},
    },
    "required": ["node_id", "title", "reason"],
}

NEXT_ACTION_RULES = (
    "You are a project planning advisor. Given a project's full graph of cards, "
    "dependencies, priorities, and goals, recommend EXACTLY ONE next action.\n\n"
    "RULES:\n"
    "- Pick the single highest-value card the user should work on RIGHT NOW.\n"
    "- Consider: dependencies (unblocked only), priority (critical > high > medium > low), "
    "estimated effort (prefer quick wins), project goals, and what unblocks the most downstream work.\n"
    "- A card is only eligible if its status is 'todo' and all its 'depends_on' dependencies are 'done'.\n"
    "- If nothing is actionable, set node_id to empty and explain why.\n"
    "- Return strict JSON matching the schema."
)


def get_next_best_action(db: Session, project_id: str) -> dict:
    """AI-powered next best action: considers dependencies, priority, effort,
    goals, and blocked tasks to recommend exactly one card to work on."""
    from app.services import graph as graph_svc

    project = db.get(models.Project, project_id)
    if not project:
        return {"node_id": "", "title": "", "reason": "Project not found."}

    nodes = db.query(models.Node).filter(models.Node.project_id == project_id).all()
    if not nodes:
        return {"node_id": "", "title": "", "reason": "No cards yet. Start with a Brain Dump."}

    # Build rich context for the LLM
    goals = [n for n in nodes if n.node_type == "Goal" and n.status != "done"]
    blocked = [n for n in nodes if graph_svc.is_blocked(db, n)]
    ready = [n for n in nodes if n.status == "todo" and not graph_svc.is_blocked(db, n)]
    in_progress = [n for n in nodes if n.status == "in_progress"]
    done = [n for n in nodes if n.status == "done"]

    # If nothing is actionable at all
    if not ready and not in_progress:
        if blocked:
            return {
                "node_id": "",
                "title": "",
                "reason": f"All remaining tasks are blocked ({len(blocked)} blocked). "
                          "Resolve a dependency to unblock progress.",
            }
        if done:
            return {
                "node_id": "",
                "title": "",
                "reason": "All cards are done. Great work! Consider adding new goals or expanding completed cards.",
            }
        return {
            "node_id": "",
            "title": "",
            "reason": "No actionable cards. Add tasks with a Brain Dump or create cards manually.",
        }

    # Gather dependency edges
    edges = db.query(models.Edge).filter(models.Edge.project_id == project_id).all()
    dep_map: dict[str, list[str]] = {}
    for e in edges:
        if e.relation == "depends_on":
            dep_map.setdefault(e.target_id, []).append(e.source_id)

    def _node_line(n: models.Node) -> str:
        meta = n.meta or {}
        priority = meta.get("priority", "none")
        effort = meta.get("time_hours", "?")
        deps = dep_map.get(n.id, [])
        dep_titles = []
        for did in deps:
            dn = next((x for x in nodes if x.id == did), None)
            if dn:
                dep_titles.append(f"{dn.title}({dn.status})")
        dep_str = f" depends_on=[{', '.join(dep_titles)}]" if dep_titles else ""
        return (
            f"- [{n.id[:8]}] [{n.node_type}] \"{n.title}\" status={n.status} "
            f"priority={priority} effort={effort}h{dep_str}"
        )

    goal_lines = "\n".join(f"- {g.title}: {g.description[:120]}" for g in goals[:5]) or "- (none)"
    ready_lines = "\n".join(_node_line(n) for n in ready[:15])
    blocked_lines = "\n".join(_node_line(n) for n in blocked[:10])
    progress_pct = round(len(done) / len(nodes) * 100) if nodes else 0

    prompt = (
        f"{NEXT_ACTION_RULES}\n\n"
        f"PROJECT: {project.name}\n"
        f"PROGRESS: {len(done)}/{len(nodes)} done ({progress_pct}%)\n\n"
        f"PROJECT GOALS:\n{goal_lines}\n\n"
        f"READY TO WORK ON (unblocked, status=todo):\n{ready_lines or '- (none)'}\n\n"
        f"IN PROGRESS:\n"
        + "\n".join(_node_line(n) for n in in_progress[:5])
        + f"\n\nBLOCKED ({len(blocked)}):\n{blocked_lines or '- (none)'}\n\n"
        "Pick the ONE best card to work on next. Return strict JSON."
    )

    provider = get_provider()
    try:
        result = provider.complete_json(prompt, NEXT_ACTION_SCHEMA)
    except Exception:
        # Fallback: pick the first ready node deterministically
        if ready:
            return {
                "node_id": ready[0].id,
                "title": ready[0].title,
                "reason": "Recommended based on dependency order (AI unavailable for smarter selection).",
            }
        return {"node_id": "", "title": "", "reason": "AI unavailable."}

    node_id = result.get("node_id", "")
    title = result.get("title", "")
    reason = result.get("reason", "")

    # Validate the returned node_id actually exists and is actionable
    if node_id:
        target = next((n for n in nodes if n.id == node_id), None)
        if not target or target.status != "todo" or graph_svc.is_blocked(db, target):
            # AI returned an invalid pick — fall back to first ready
            if ready:
                node_id = ready[0].id
                title = ready[0].title
                reason = f"Fallback: {title} is the first unblocked ready task."

    return {"node_id": node_id, "title": title, "reason": reason}