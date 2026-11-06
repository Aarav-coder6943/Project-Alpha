from abc import ABC, abstractmethod
from typing import Optional


class LLMProvider(ABC):
    name: str = "abstract"
    model: str = ""

    def _messages_to_prompt(self, messages: list[dict]) -> str:
        parts = []
        for m in messages:
            role = m.get("role", "user")
            content = m.get("content", "")
            parts.append(f"{role.upper()}: {content}")
        return "\n\n".join(parts) + "\n\nAssistant:"

    @abstractmethod
    def complete_json(self, prompt: str, schema: dict, system: Optional[str] = None) -> dict:
        """Ask the model for a structured JSON object matching `schema`."""

    @abstractmethod
    def chat(self, messages: list[dict], temperature: float = 0.7) -> str:
        """Free-form chat. messages: [{role, content}]"""

    @abstractmethod
    def embed(self, text: str) -> list[float]:
        """Return embedding vector for semantic search."""