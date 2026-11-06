"""OpenCode coding provider — OpenCode is the worker, Project Alpha is the planner.

The adapter only formats the CodingTask and hands it to the OpenCode CLI
(`opencode run "<prompt>"`) in the configured working directory. If the CLI
is not installed the composed prompt is returned ready-to-paste instead.
Nothing about OpenCode's internals is reproduced here.
"""

import os
import shutil
import subprocess

from app import config
from app.coding.base import CodingProvider, CodingTask, CodingTaskResult, compose_prompt

# Windows command-line length limit is ~32k; stay well under it.
_MSG_LIMIT = 20_000


def _repo_root() -> str:
    return os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))


class OpenCodeCodingProvider(CodingProvider):
    name = "opencode"

    def __init__(self, binary: str | None = None, workdir: str | None = None,
                 timeout: int | None = None):
        self.binary = binary or config.OPENCODE_BIN
        self.workdir = workdir or config.OPENCODE_WORKDIR or _repo_root()
        self.timeout = timeout or config.OPENCODE_TIMEOUT

    def available(self) -> bool:
        return shutil.which(self.binary) is not None

    def execute(self, task: CodingTask) -> CodingTaskResult:
        prompt = compose_prompt(task)
        if not self.available():
            return CodingTaskResult(
                provider=self.name,
                status="prompt_ready",
                summary=(
                    f"OpenCode CLI '{self.binary}' not found — the task prompt is ready "
                    "to paste into OpenCode, or install the CLI and restart."
                ),
                prompt=prompt,
            )

        message = prompt
        truncated = False
        if len(message) > _MSG_LIMIT:
            message = message[:_MSG_LIMIT]
            truncated = True
        try:
            proc = subprocess.run(
                [self.binary, "run", message],
                cwd=self.workdir,
                capture_output=True,
                text=True,
                timeout=self.timeout,
            )
        except FileNotFoundError:
            return CodingTaskResult(
                provider=self.name,
                status="prompt_ready",
                summary=f"OpenCode CLI '{self.binary}' not found — prompt ready to paste.",
                prompt=prompt,
            )
        except subprocess.TimeoutExpired:
            return CodingTaskResult(
                provider=self.name,
                status="error",
                summary=f"OpenCode timed out after {self.timeout}s.",
                prompt=prompt,
                error="timeout",
            )

        output = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
        if truncated:
            output = f"[prompt truncated to {_MSG_LIMIT} chars]\n" + output
        if proc.returncode == 0:
            return CodingTaskResult(
                provider=self.name,
                status="done",
                summary="OpenCode completed the task.",
                output=output[-8000:],
                prompt=prompt,
            )
        return CodingTaskResult(
            provider=self.name,
            status="error",
            summary=f"OpenCode exited with code {proc.returncode}.",
            output=output[-8000:],
            prompt=prompt,
            error=f"exit code {proc.returncode}",
        )