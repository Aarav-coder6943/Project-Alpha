"""Deterministic mock provider so Project Alpha runs with zero keys.

Brain dumps are split into sentence-level cards, dependency chains are
auto-built, and estimates are seeded from text hashes so results are stable.
"""

import hashlib
import json
import math
import re

from app.llm.base import LLMProvider

HARDWARE = ["raspberry", "pi", "touchscreen", "battery", "screen", "cad", "enclosure", "case", "sensor", "motor", "pcb", "wiring"]
SOFTWARE = ["app", "os", "android", "ios", "software", "api", "database", "frontend", "backend", "code", "github", "repo", "music player"]

AGENT_OUTPUT_SCHEMAS = {
    "ResearchBriefing", "ExecutionPlan", "DraftedOutput", "CodeOutput",
    "TestingReport", "DebuggingReport", "DesignOutput", "DocumentationOutput",
}


def _split_sentences(text: str) -> list[str]:
    parts = re.split(r"(?<=[.!?])\s+|\n+", text)
    out = []
    for p in parts:
        p = p.strip().strip(".").strip()
        if len(p) > 2:
            out.append(p)
    return out


def _seeded(text: str) -> float:
    return int(hashlib.md5(text.encode()).hexdigest()[:8], 16) / 0xFFFFFFFF


def _estimate(text: str) -> dict:
    seed = _seeded(text)
    difficulty = ["trivial", "easy", "medium", "hard", "expert"][math.floor(seed * 5) % 5]
    base_hours = [2, 4, 8, 16, 32, 60][math.floor(seed * 6) % 6]
    return {
        "difficulty": difficulty,
        "time_hours": base_hours,
        "cost_usd": int(base_hours * (8 + seed * 30)),
        "risk": ["low", "medium", "high"][math.floor(seed * 3) % 3],
        "confidence": round(0.55 + (seed % 0.4), 2),
    }


class MockProvider(LLMProvider):
    name = "mock"
    model = "mock-1"

    def complete_json(self, prompt: str, schema: dict, system: str | None = None) -> dict:
        schema_id = (schema or {}).get("title", "")
        if schema_id and "Clarify" in schema_id:
            return self._mock_clarify(prompt)
        # Project memory distillation (PROMPT 19)
        if schema_id and "Memories" in schema_id:
            return self._mock_memory_extract(prompt)
        # Agent output schemas — must be checked before the "Plan" check
        # because "ExecutionPlan" contains "Plan".
        if schema_id in AGENT_OUTPUT_SCHEMAS:
            return self._mock_agent_output(prompt, schema_id)
        # note: "ExpandPlan" contains "Plan" — "Expand" must be checked first
        if schema_id and "Expand" in schema_id:
            return self._mock_expand(prompt)
        if schema_id and "Plan" in schema_id:
            return self._mock_plan(prompt)
        if schema_id and "Suggestions" in schema_id:
            return {"suggestions": [
                "Break this card into smaller steps before starting.",
                "Add a deadline so the AI can track your timeline.",
                "Consider creating a Research card for open questions.",
            ]}
        if schema_id and "Checklist" in schema_id:
            return {"items": [
                "Gather requirements and constraints",
                "Research available options",
                "Draft the first implementation",
                "Test against acceptance criteria",
                "Review and document results",
            ]}
        if schema_id and "ExecutableTask" in schema_id:
            return self._mock_task(prompt)
        if schema_id and "AutonomousDump" in schema_id:
            return self._mock_dump(prompt)
        if schema_id and "NextAction" in schema_id:
            return self._mock_next_action(prompt)
        return self._mock_plan(prompt)

    def chat(self, messages: list[dict], temperature: float = 0.7) -> str:
        last = messages[-1].get("content", "") if messages else ""
        if len(last) > 3:
            return (
                "I'm running in mock mode (no AI provider configured). I parsed your message: "
                f"\"{last[:120]}{'...' if len(last) > 120 else ''}\"\n\n"
                "Add a GEMINI_API_KEY to server/.env (or start Ollama) and restart the server "
                "for real AI responses. Gemini is recommended — it's fast and gives reliable "
                "structured JSON for graph generation."
            )
        return "Mock mode: configure an AI provider to get real answers."

    def embed(self, text: str) -> list[float]:
        vec = []
        seed = _seeded(text)
        x = seed
        for i in range(192):
            x = math.sin(x * 9301.0 + i) * 49297.0
            vec.append(x % 1.0)
        norm = math.sqrt(sum(v * v for v in vec))
        return [v / norm for v in vec]

    # ---------------- mock brains ----------------

    def _mock_memory_extract(self, prompt: str) -> dict:
        """Deterministic stand-in for memory distillation. Only extracts a memory
        when the conversation clearly contains durable information, so trivial
        chatter never becomes permanent project memory."""
        conv = prompt.split("CONVERSATION:", 1)[-1] if "CONVERSATION:" in prompt else prompt
        if "EXISTING PROJECT MEMORY:" in conv:
            conv = conv.split("EXISTING PROJECT MEMORY:", 1)[0]
        low = conv.lower()
        mems: list[dict] = []

        def add(kind: str, content: str) -> None:
            content = content.strip().strip(".").strip()
            if content and len(mems) < 5 and content not in [m["content"] for m in mems]:
                mems.append({"kind": kind, "content": content + "."})

        sentences = [s for s in re.split(r"[.!?\n]+", conv) if len(s.strip()) > 3]
        sentences = [re.sub(r"^\s*(user|assistant)\s*:\s*", "", s, flags=re.I) for s in sentences]

        m = re.search(r"\$\s?([\d,]+)", conv)
        if m:
            add("budget", f"Budget is around ${m.group(1)} for this project")

        tech = [t for t in ["raspberry pi", "next.js", "react", "flutter", "kotlin", "android",
                            "ios", "python", "arduino", "sqlite", "tailwind", "node.js"]
                if t in low]
        if tech:
            add("technology", f"Selected technology: {tech[0]}")

        req = next((s for s in sentences if any(w in s.lower() for w in [
            "need", "want", "must", "require", "has to", "should support", "support "
        ])), None)
        if req:
            add("requirement", req)

        dec = next((s for s in sentences if any(w in s.lower() for w in [
            "decide", "decided", "chose", "chosen", "selected", "going with", "we'll use"
        ])), None)
        if dec:
            add("decision", dec)

        con = next((s for s in sentences if any(w in s.lower() for w in [
            "can't", "cannot", "must be", "limited to", "within ", "deadline", "only "
        ])), None)
        if con:
            add("constraint", con)

        disc = next((s for s in sentences if any(w in s.lower() for w in [
            "found", "discovered", "learned", "turns out", "actually works", "boots in"
        ])), None)
        if disc:
            add("discovery", disc)

        return {"memories": mems}

    def _mock_clarify(self, prompt: str) -> dict:
        text = prompt.split("RAW TEXT:", 1)[-1] if "RAW TEXT:" in prompt else prompt
        if "\nReturn strict JSON" in text:
            text = text.split("\nReturn strict JSON", 1)[0]
        low = text.lower()
        out = []

        def maybe(cond: bool, question: str, options: list[str]) -> None:
            if cond and len(out) < 4:
                out.append({"question": question, "options": options})

        maybe(not any(w in low for w in ["budget", "$", "cheap", "cost", "price"]),
              "What is your approximate budget?",
              ["Under $100", "$100 - $300", "$300 - $1000", "No budget constraint"])
        maybe(not any(w in low for w in ["battery", "portable", "cordless", "rechargeable", "usb-c"]),
              "Do you want portable battery operation?",
              ["Yes, battery powered", "No, plugged in only"])
        maybe(not any(w in low for w in ["bluetooth", "bt", "wireless"]),
              "Do you need Bluetooth?",
              ["Yes", "No"])
        maybe(not any(w in low for w in ["button", "physical control", "knob", "dial", "switch"]),
              "Do you want physical controls?",
              ["Yes, physical buttons", "No, touchscreen only"])
        maybe(not any(w in low for w in ["case", "enclosure", "3d print", "cad", "hardware design"]),
              "Are you comfortable designing hardware?",
              ["Yes, I will design it", "No, use off-the-shelf parts"])
        maybe(not any(w in low for w in ["learning", "product", "gift", "hobby", "beginner"]),
              "Is this a learning project or a finished product?",
              ["Learning project", "Finished product"])
        return {"questions": out}

    def _mock_plan(self, prompt: str) -> dict:
        text = prompt.split("RAW TEXT:", 1)[-1] if "RAW TEXT:" in prompt else prompt
        if "\nReturn strict JSON" in text:
            text = text.split("\nReturn strict JSON", 1)[0]
        sentences = _split_sentences(text)
        if not sentences:
            sentences = ["Build the project"]

        def add(section: str, knowledge: str, title: str, description: str = "") -> None:
            est = _estimate(title)
            nodes.append({
                "title": title if len(title) <= 80 else title[:77] + "...",
                "section": section,
                "knowledge": knowledge,
                "description": description or title,
                "difficulty": est["difficulty"],
                "time_hours": est["time_hours"],
                "cost_usd": est["cost_usd"],
                "risk": est["risk"],
                "confidence": est["confidence"],
            })

        nodes: list[dict] = []
        RESEARCH_WORDS = ["research", "compare", "investigate", "evaluate", "options", "find out", "check", "look into"]
        DECISION_WORDS = ["which", "maybe", "not sure", "decide", "choice", "don't know", "either"]
        REQUIREMENT_WORDS = ["want", "need", "must", "require", "with", "using", "has", "should"]
        RISK_WORDS = ["risk", "danger", "concern", "afraid", "worried", "hard", "expensive"]

        goal = sentences[0]
        add("goal", "KNOWN", goal)

        reqs, tasks, res, risks, unk = [], [], [], [], []
        for s in sentences[1:]:
            low = s.lower()
            if "?" in s:
                unk.append(s)
            elif any(w in low for w in RESEARCH_WORDS):
                res.append(s)
            elif any(w in low for w in DECISION_WORDS):
                reqs.append(("decide", s))
            elif any(w in low for w in RISK_WORDS):
                risks.append(s)
            elif any(w in low for w in REQUIREMENT_WORDS):
                reqs.append(("req", s))
            else:
                tasks.append(s)

        for kind, s in reqs:
            if kind == "decide":
                add("requirements", "DECISION", f"Decide: {s}", s)
            else:
                add("requirements", "KNOWN", s)
        if not reqs:
            add("requirements", "ASSUMPTION", "Define requirements and constraints",
                "Assumed scope — the dump did not state concrete requirements.")

        for s in res:
            add("research", "UNKNOWN", s)
        if not res:
            low = " ".join(sentences).lower()
            topic = "hardware" if any(w in low for w in HARDWARE) else (
                "software" if any(w in low for w in SOFTWARE) else "components")
            add("research", "UNKNOWN", f"Research available {topic} options",
                "Investigate which options fit the goal before building.")

        for s in tasks:
            add("tasks", "TASK", s)
        if not tasks:
            add("tasks", "TASK", "Design the system",
                "Sketch the architecture and layout of the project.")
            add("tasks", "TASK", "Assemble the prototype",
                "Put the components together into a first working build.")
            add("tasks", "TASK", "Test and iterate",
                "Verify the build against the requirements and refine.")

        for s in risks:
            add("risks", "UNKNOWN", s)
        if not risks:
            seed = _seeded(goal)
            pool = ["Component availability may delay the build",
                    "Costs may exceed the planned budget",
                    "New skills may take longer than expected"]
            add("risks", "UNKNOWN", pool[math.floor(seed * len(pool)) % len(pool)])

        for s in unk:
            add("unknowns", "UNKNOWN", s)
        if not unk:
            seed = _seeded(goal + "?")
            pool = ["What is the exact total cost?",
                    "Which parts are in stock?",
                    "How steep is the learning curve?"]
            add("unknowns", "UNKNOWN", pool[math.floor(seed * len(pool)) % len(pool)])

        task_count = sum(1 for n in nodes if n["section"] == "tasks")
        if task_count:
            task_titles = [n["title"] for n in nodes if n["section"] == "tasks"]
            for k in range((task_count + 2) // 3):
                add("milestones", "ASSUMPTION", f"Milestone {k + 1}: {task_titles[k * 3]}",
                    "Checkpoint assumed from the task sequence.")
        else:
            add("milestones", "ASSUMPTION", "Milestone 1: Working prototype",
                "Assumed checkpoint for a first complete build.")

        first_task = next((n for n in nodes if n["section"] == "tasks"), None)
        add("next_action", "TASK", f"First step: {first_task['title']}",
            "Suggested next action — the highest-value place to start.")

        return {
            "summary": f"Generated a project plan with {len(nodes)} cards.",
            "nodes": nodes,
            "dependencies": [],
        }

    def _mock_expand(self, prompt: str) -> dict:
        m = re.search(r"TITLE: (.+)", prompt)
        title = m.group(1).strip()[:60] if m else "Task"
        steps = ["Research requirements", "Design approach", "Implement core", "Test and verify"]
        nodes = []
        deps = []
        for i, s in enumerate(steps):
            est = _estimate(f"{title} {s}")
            nodes.append({
                "title": f"{title}: {s}",
                "type": "Task",
                "description": f"Sub-task for \"{title}\"",
                "difficulty": est["difficulty"],
                "time_hours": max(1, est["time_hours"] // 4),
                "cost_usd": max(0, est["cost_usd"] // 4),
                "risk": "low",
                "confidence": 0.6,
            })
            if i > 0:
                deps.append({"from": i - 1, "to": i, "relation": "depends_on"})
        return {"nodes": nodes, "dependencies": deps}

    def _mock_dump(self, prompt: str) -> dict:
        m = re.search(r"NODE TITLE: (.+)", prompt)
        title = m.group(1).strip()[:60] if m else "Idea"
        raw = prompt.split("RAW THOUGHTS:", 1)[-1].strip() or title
        topics = _split_sentences(raw)[:5] or [f"Explore {title}", f"Design {title}", f"Build {title}"]
        nodes = []
        deps = []
        for i, t in enumerate(topics):
            est = _estimate(f"{title} {t}")
            nodes.append({
                "title": f"{title}: {t[:48]}",
                "type": ["Idea", "Research", "Task", "Question", "Decision"][i % 5],
                "description": f"AI-mapped thought derived from \"{title}\"",
                "difficulty": est["difficulty"],
                "time_hours": max(1, est["time_hours"] // 3),
                "cost_usd": max(0, est["cost_usd"] // 3),
                "risk": est["risk"],
                "confidence": 0.55,
                "agent": "research",
            })
            if i > 0:
                deps.append({"from": i - 1, "to": i, "relation": "depends_on"})
        return {
            "summary": f"Mapped “{title}” into {len(nodes)} ideas.",
            "nodes": nodes,
            "dependencies": deps,
        }

    def _mock_agent_output(self, prompt: str, schema_id: str) -> dict:
        if schema_id == "ResearchBriefing":
            return {
                "summary": "Mock research briefing — configure an AI provider for real findings.",
                "key_findings": ["The topic is feasible with existing components", "Two main approaches exist"],
                "options": ["Option A: off-the-shelf parts", "Option B: custom build"],
                "sources": ["Add a GEMINI_API_KEY to server/.env or start Ollama for live research"],
                "recommendation": "Start with Option A to validate quickly.",
            }
        if schema_id == "ExecutionPlan":
            return {
                "steps": ["Define requirements", "Design the approach", "Implement the core", "Verify against criteria"],
                "milestones": ["M1: design approved", "M2: core works", "M3: verified"],
                "risks": ["Scope creep", "Unavailable components"],
                "first_action": "Define requirements",
            }
        if schema_id == "DraftedOutput":
            return {
                "title": "Draft",
                "content": "Mock draft — configure an AI provider (Gemini or Ollama) for real writing.",
            }
        if schema_id == "CodeOutput":
            return {
                "implementation_summary": "Mock implementation",
                "code": "# TODO: real code requires an AI provider (Gemini or Ollama)",
                "files_changed": ["src/main.py"],
                "tests": ["test_main.py"],
            }
        if schema_id == "TestingReport":
            return {
                "test_cases": ["Core flow works", "Edge case handled"],
                "issues": ["None detected (mock)"],
                "recommendation": "Configure an AI provider for a real test run.",
            }
        if schema_id == "DebuggingReport":
            return {
                "root_cause": "Unknown (mock)",
                "fix": "Check the logs with a real AI provider",
                "verification": "Re-run after the fix is applied",
            }
        if schema_id == "DesignOutput":
            return {
                "concept": "Mock design concept",
                "specifications": ["S1: define the core layout"],
                "assets": [],
            }
        return {
            "title": "Documentation",
            "sections": ["Overview", "Setup", "Usage"],
        }

    def _mock_task(self, prompt: str) -> dict:
        m = re.search(r"\u201c(.+?)\u201d", prompt)
        title = (m.group(1) if m else "Task").strip()[:80]
        return {
            "objective": f"Complete \u201c{title}\u201d to a verifiable, done state.",
            "required_context": "The card's description, project decisions, dependencies, and prior chat in Project Alpha.",
            "inputs": ["Card description and linked resources", "Dependency context from the project graph"],
            "expected_output": f"A finished, verified deliverable for \u201c{title}\u201d.",
            "completion_criteria": [
                "Every step in the card description is done",
                "The expected output exists and has been reviewed",
                "Dependent cards are updated and unblocked",
            ],
            "recommended_agent": "planning",
        }

    def _mock_next_action(self, prompt: str) -> dict:
        """Parse READY TO WORK ON from the prompt and pick the first eligible card."""
        ready_section = prompt.split("READY TO WORK ON")[-1] if "READY TO WORK ON" in prompt else ""
        blocked_section = prompt.split("BLOCKED")[-1] if "BLOCKED" in ready_section else ""
        # Find first card line: - [xxxxxxxx] [Type] "Title" ...
        import re as _re
        match = _re.search(r'\[([a-f0-9]{8})\]\s+\[(\w+)\]\s+"([^"]+)"', ready_section)
        if match:
            nid = match.group(1)
            title = match.group(3)
            return {
                "node_id": nid,
                "title": title,
                "reason": f"Mock: {title} is the first unblocked ready task with the fewest dependencies.",
            }
        return {"node_id": "", "title": "", "reason": "No actionable cards found (mock)."}

    def health(self) -> dict:
        return {"provider": "mock", "model": "mock-1", "note": "no AI configured"}