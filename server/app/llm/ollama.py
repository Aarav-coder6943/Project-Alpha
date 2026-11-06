import json

import requests

from app.config import OLLAMA_EMBEDDING_MODEL, OLLAMA_HOST, OLLAMA_MODEL
from app.llm.base import LLMProvider


class OllamaProvider(LLMProvider):
    name = "ollama"
    model = OLLAMA_MODEL

    def __init__(self, host: str):
        self.host = host.rstrip("/")

    def _available(self) -> bool:
        try:
            return requests.get(f"{self.host}/api/tags", timeout=5).ok
        except requests.RequestException:
            return False

    def complete_json(self, prompt: str, schema: dict, system: str | None = None) -> dict:
        messages = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})

        resp = requests.post(
            f"{self.host}/api/chat",
            json={
                "model": OLLAMA_MODEL,
                "messages": messages,
                "stream": False,
                "format": "json",
                "options": {"temperature": 0.3},
            },
            timeout=180,
        )
        resp.raise_for_status()
        text = resp.json()["message"]["content"]
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            start = text.find("{")
            end = text.rfind("}")
            if start != -1 and end > start:
                return json.loads(text[start : end + 1])
            raise ValueError(f"Ollama did not return valid JSON: {text[:500]}")

    def chat(self, messages: list[dict], temperature: float = 0.7) -> str:
        body = {"model": OLLAMA_MODEL, "messages": messages, "stream": False, "options": {"temperature": temperature}}
        resp = requests.post(f"{self.host}/api/chat", json=body, timeout=180)
        resp.raise_for_status()
        return resp.json()["message"]["content"]

    def embed(self, text: str) -> list[float]:
        resp = requests.post(
            f"{self.host}/api/embeddings",
            json={"model": OLLAMA_EMBEDDING_MODEL, "prompt": text},
            timeout=60,
        )
        resp.raise_for_status()
        return resp.json()["embedding"]