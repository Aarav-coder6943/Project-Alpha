"""Coding agent adapter — provider-independent worker interface.

The planner (Project Alpha services) composes a CodingTask — task, task context,
project context, requirements, dependencies, relevant files, and acceptance
criteria — and hands it to a CodingProvider. Providers are workers: they
execute the task (OpenCode CLI, LLM, ...) and return a CodingTaskResult.
Project Alpha plans; it never reproduces the worker itself.
"""

from app.coding.base import CodingProvider, CodingTask, CodingTaskResult, compose_prompt

__all__ = ["CodingProvider", "CodingTask", "CodingTaskResult", "compose_prompt"]