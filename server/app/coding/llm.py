"""LLM coding provider — executes the task through the app's configured LLM
provider (gemini | ollama | mock) via the Coding agent abstraction, so the
worker stays provider-independent and zero-key demos still work.
"""

import json

from app.agents import get_agent
from app.coding.base import CodingProvider, CodingTask, CodingTaskResult, compose_prompt


class LLMCodingProvider(CodingProvider):
    name = "llm"

    def execute(self, task: CodingTask) -> CodingTaskResult:
        prompt = compose_prompt(task)
        try:
            out = get_agent("coding").execute(input_={"task": prompt})
        except Exception as e:
            return CodingTaskResult(
                provider=self.name,
                status="error",
                summary="LLM coding agent failed.",
                prompt=prompt,
                error=str(e),
            )
        if isinstance(out, dict):
            summary = str(out.get("implementation_summary") or "Coding agent finished.").strip()
            files = [str(f) for f in out.get("files_changed") or [] if str(f).strip()]
            body = json.dumps(out, indent=2, ensure_ascii=False)
        else:
            summary = str(out)[:300]
            files = []
            body = str(out)
        return CodingTaskResult(
            provider=self.name,
            status="done",
            summary=summary,
            output=body,
            prompt=prompt,
            files_changed=files,
        )