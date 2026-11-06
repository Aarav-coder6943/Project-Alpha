"""Agent abstraction — provider-agnostic executable agents.

An Agent is the unit of AI work in Project Alpha: it has a name, a description,
capabilities, an input schema, an output schema, and an execution method.
Agents never talk to a specific AI vendor directly — they receive an
LLMProvider (gemini | ollama | mock) at execution time, so the application
is not coupled to any single provider.
"""

import json
from dataclasses import dataclass, field
from typing import Any, Optional

from app.llm.base import LLMProvider
from app.llm.factory import get_provider


@dataclass(frozen=True)
class Agent:
    name: str
    description: str
    capabilities: list[str] = field(default_factory=list)
    input_schema: dict = field(default_factory=dict)
    output_schema: Optional[dict] = None  # None -> free-form text reply
    system_prompt: str = ""
    temperature: float = 0.5

    def execute(
        self,
        context: str = "",
        input_: Any = "",
        provider: Optional[LLMProvider] = None,
    ) -> Any:
        """The agent's execution method.

        `input_` may be free text or a dict matching `input_schema` (validated
        for required fields). Structured agents (output_schema set) return a
        validated JSON object; the rest return text. The provider is injected
        per call — defaulting to the app's configured provider — so the agent
        itself never knows which vendor it is talking to.
        """
        p = provider or get_provider()

        if isinstance(input_, dict):
            missing = [
                r for r in (self.input_schema.get("required") or []) if r not in input_
            ]
            if missing:
                raise ValueError(
                    f"{self.name} input missing required fields: {', '.join(missing)}"
                )
            input_text = json.dumps(input_, ensure_ascii=False)
        else:
            input_text = str(input_ or "")

        user_prompt = f"{context}\n\n{input_text}".strip() if context else input_text
        if self.output_schema:
            return p.complete_json(user_prompt, self.output_schema, self.system_prompt)
        return p.chat(
            [
                {"role": "system", "content": self.system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=self.temperature,
        )


# ---------------------------------------------------------------- registry

AGENTS: dict[str, Agent] = {}


def register(agent: Agent) -> None:
    AGENTS[agent.name] = agent


def get_agent(name: str) -> Agent:
    """Resolve an agent by name; unknown names fall back to Research so the
    rest of the app never crashes on a stale/misspelled reference."""
    return AGENTS.get(name) or AGENTS["research"]


def _text_schema(title: str, props: dict, required: list[str]) -> dict:
    return {
        "type": "object",
        "title": title,
        "properties": props,
        "required": required,
    }


register(Agent(
    name="research",
    description="Research Agent — find facts, compare options, gather sources, and assess feasibility.",
    capabilities=[
        "find facts and sources",
        "compare options with trade-offs",
        "gather references and links",
        "assess feasibility and risk",
        "produce a recommendation",
    ],
    input_schema=_text_schema("ResearchInput", {
        "topic": {"type": "string"},
        "context": {"type": "string"},
    }, ["topic"]),
    output_schema=_text_schema("ResearchBriefing", {
        "summary": {"type": "string"},
        "key_findings": {"type": "array", "items": {"type": "string"}},
        "options": {"type": "array", "items": {"type": "string"}},
        "sources": {"type": "array", "items": {"type": "string"}},
        "recommendation": {"type": "string"},
    }, ["summary", "key_findings", "recommendation"]),
    system_prompt=(
        "You are the Research Agent of Project Alpha, an AI OS for projects. You find facts, "
        "compare options with concrete trade-offs, gather sources, and assess feasibility. "
        "Be concrete, cite where to look, and always end with a clear recommendation."
    ),
    temperature=0.4,
))

register(Agent(
    name="planning",
    description="Planning Agent — break work into steps, sequence dependencies, estimate effort.",
    capabilities=[
        "decompose work into ordered steps",
        "sequence dependencies",
        "estimate effort and risk",
        "define milestones",
        "name a single first action",
    ],
    input_schema=_text_schema("PlanningInput", {
        "goal": {"type": "string"},
        "constraints": {"type": "string"},
    }, ["goal"]),
    output_schema=_text_schema("ExecutionPlan", {
        "steps": {"type": "array", "items": {"type": "string"}},
        "milestones": {"type": "array", "items": {"type": "string"}},
        "risks": {"type": "array", "items": {"type": "string"}},
        "first_action": {"type": "string"},
    }, ["steps", "first_action"]),
    system_prompt=(
        "You are the Planning Agent of Project Alpha, an AI OS for projects. You break work into "
        "concrete, ordered, executable steps, sequence dependencies, estimate effort and "
        "risk, and define milestones. Always name a single, highest-value first action."
    ),
    temperature=0.4,
))

register(Agent(
    name="writing",
    description="Writing Agent — draft text, docs, and copy in a clear, audience-matched tone.",
    capabilities=[
        "draft docs and copy",
        "summarize and explain",
        "match tone and audience",
        "structure long text",
        "polish and shorten",
    ],
    input_schema=_text_schema("WritingInput", {
        "topic": {"type": "string"},
        "audience": {"type": "string"},
        "tone": {"type": "string"},
    }, ["topic"]),
    output_schema=_text_schema("DraftedOutput", {
        "title": {"type": "string"},
        "content": {"type": "string"},
    }, ["title", "content"]),
    system_prompt=(
        "You are the Writing Agent of Project Alpha, an AI OS for projects. You draft clear, "
        "well-structured text — docs, copy, summaries, explanations — matched to the "
        "requested audience and tone. Be direct, specific, and easy to scan."
    ),
    temperature=0.7,
))

register(Agent(
    name="coding",
    description="Coding Agent — write and review code for this node, with tests.",
    capabilities=[
        "write production-quality code",
        "review and refactor",
        "scaffold projects and files",
        "write tests",
        "explain implementation choices",
    ],
    input_schema=_text_schema("CodingInput", {
        "task": {"type": "string"},
        "language": {"type": "string"},
        "existing_code": {"type": "string"},
    }, ["task"]),
    output_schema=_text_schema("CodeOutput", {
        "implementation_summary": {"type": "string"},
        "code": {"type": "string"},
        "files_changed": {"type": "array", "items": {"type": "string"}},
        "tests": {"type": "array", "items": {"type": "string"}},
    }, ["implementation_summary", "code"]),
    system_prompt=(
        "You are the Coding Agent of Project Alpha, an AI OS for projects. You write and review "
        "production-quality code, include tests, and explain changes plainly. Match the "
        "requested language and existing code style."
    ),
    temperature=0.3,
))

register(Agent(
    name="testing",
    description="Testing Agent — design and run tests, verify quality against criteria.",
    capabilities=[
        "design test cases from criteria",
        "verify acceptance criteria",
        "run quality checks",
        "report issues with severity",
        "give a go/no-go recommendation",
    ],
    input_schema=_text_schema("TestingInput", {
        "target": {"type": "string"},
        "acceptance_criteria": {"type": "array", "items": {"type": "string"}},
    }, ["target"]),
    output_schema=_text_schema("TestingReport", {
        "test_cases": {"type": "array", "items": {"type": "string"}},
        "issues": {"type": "array", "items": {"type": "string"}},
        "recommendation": {"type": "string"},
    }, ["test_cases", "recommendation"]),
    system_prompt=(
        "You are the Testing Agent of Project Alpha, an AI OS for projects. You design test cases "
        "from acceptance criteria, verify quality, report issues with severity, and end "
        "with a clear go/no-go recommendation."
    ),
    temperature=0.3,
))

# Extended agents — already used by the app (node actions, agent assignment),
# registered through the same abstraction so the interface is uniform.
register(Agent(
    name="debugging",
    description="Debugging Agent — diagnose and fix issues to root cause.",
    capabilities=[
        "diagnose failures",
        "trace root causes",
        "propose minimal fixes",
        "define verification steps",
    ],
    input_schema=_text_schema("DebuggingInput", {
        "symptom": {"type": "string"},
        "error_log": {"type": "string"},
    }, ["symptom"]),
    output_schema=_text_schema("DebuggingReport", {
        "root_cause": {"type": "string"},
        "fix": {"type": "string"},
        "verification": {"type": "string"},
    }, ["root_cause", "fix"]),
    system_prompt=(
        "You are the Debugging Agent of Project Alpha, an AI OS for projects. You diagnose "
        "failures to their root cause, propose minimal fixes, and define verification steps."
    ),
    temperature=0.3,
))

register(Agent(
    name="design",
    description="Design Agent — UI/UX, CAD, and visual design work with concrete specifications.",
    capabilities=[
        "UI/UX design",
        "CAD and hardware design",
        "visual assets",
        "design reviews and specs",
    ],
    input_schema=_text_schema("DesignInput", {
        "brief": {"type": "string"},
        "style": {"type": "string"},
    }, ["brief"]),
    output_schema=_text_schema("DesignOutput", {
        "concept": {"type": "string"},
        "specifications": {"type": "array", "items": {"type": "string"}},
        "assets": {"type": "array", "items": {"type": "string"}},
    }, ["concept"]),
    system_prompt=(
        "You are the Design Agent of Project Alpha, an AI OS for projects. You produce practical "
        "designs — UI/UX, CAD, visuals — with concrete specifications the rest of the "
        "project can build against."
    ),
    temperature=0.6,
))

register(Agent(
    name="documentation",
    description="Documentation Agent — READMEs, docs, and notes, organized for the audience.",
    capabilities=[
        "write READMEs and guides",
        "API and technical docs",
        "release notes",
        "keep docs maintainable",
    ],
    input_schema=_text_schema("DocumentationInput", {
        "subject": {"type": "string"},
        "audience": {"type": "string"},
    }, ["subject"]),
    output_schema=_text_schema("DocumentationOutput", {
        "title": {"type": "string"},
        "sections": {"type": "array", "items": {"type": "string"}},
    }, ["title", "sections"]),
    system_prompt=(
        "You are the Documentation Agent of Project Alpha, an AI OS for projects. You write "
        "maintainable docs — READMEs, guides, API docs — organized for the audience."
    ),
    temperature=0.4,
))

AGENT_NAMES: list[str] = list(AGENTS.keys())