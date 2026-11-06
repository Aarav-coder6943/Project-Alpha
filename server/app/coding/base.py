"""Coding agent adapter — provider-independent worker interface.

The planner (Project Alpha services) composes a CodingTask — task, task context,
project context, requirements, dependencies, relevant files, and acceptance
criteria — and hands it to a CodingProvider. Providers are workers: they
execute the task (via the OpenCode CLI, an LLM, ...) and return a
CodingTaskResult. Project Alpha plans; it never reproduces the worker itself.
"""

from abc import ABC, abstractmethod
from dataclasses import dataclass, field


@dataclass
class CodingTask:
    task: str = ""                          # e.g. "Implement the audio player component."
    task_context: str = ""                  # node description, attached task spec, notes
    project_context: str = ""               # project name, description, relevant decisions
    requirements: list[str] = field(default_factory=list)
    dependencies: list[str] = field(default_factory=list)
    relevant_files: list[str] = field(default_factory=list)
    acceptance_criteria: list[str] = field(default_factory=list)


@dataclass
class CodingTaskResult:
    provider: str
    status: str             # done | error | prompt_ready
    summary: str = ""
    output: str = ""
    prompt: str = ""        # the composed prompt, always returned
    files_changed: list[str] = field(default_factory=list)
    error: str = ""


class CodingProvider(ABC):
    name: str = "abstract"

    @abstractmethod
    def execute(self, task: CodingTask) -> CodingTaskResult:
        """Execute the task, or return it as a ready-to-run prompt."""


def compose_prompt(task: CodingTask) -> str:
    """Format a CodingTask into the prompt handed to the worker. Shared by all
    providers so every worker sees the same structured task."""
    lines = [f"# Coding Task: {task.task}", ""]
    if task.task_context:
        lines += ["## Task Context", task.task_context, ""]
    if task.project_context:
        lines += ["## Project Context", task.project_context, ""]
    if task.requirements:
        lines += ["## Requirements"] + [f"- {r}" for r in task.requirements] + [""]
    if task.dependencies:
        lines += ["## Dependencies"] + [f"- {d}" for d in task.dependencies] + [""]
    if task.relevant_files:
        lines += ["## Relevant Files"] + [f"- {f}" for f in task.relevant_files] + [""]
    if task.acceptance_criteria:
        lines += ["## Acceptance Criteria"] + [f"- {c}" for c in task.acceptance_criteria] + [""]
    lines += [
        "Implement the task above. Do not ask for clarification. Work until the "
        "acceptance criteria are satisfied, then report exactly what you changed "
        "and how you verified it.",
    ]
    return "\n".join(lines)