"""OpenAI-compatible chat completions provider (Groq, OpenRouter, OpenAI, custom)."""
import json
import logging

import requests

from app.llm.base import LLMProvider

logger = logging.getLogger(__name__)


class OpenAICompatProvider(LLMProvider):
    def __init__(self, name: str, base_url: str, api_key: str, model: str):
        self.name = name
        self.base_url = base_url.rstrip("/")
        self.api_key = (api_key or "").strip()
        self.model = model or ""

    def _headers(self) -> dict:
        h = {"Content-Type": "application/json"}
        if self.api_key:
            h["Authorization"] = f"Bearer {self.api_key}"
        return h

    def _chat(self, messages: list[dict], temperature: float, response_format: dict | None = None, timeout: int = 120) -> str:
        body: dict = {"model": self.model, "messages": messages, "temperature": temperature}
        if response_format:
            body["response_format"] = response_format
        try:
            resp = requests.post(f"{self.base_url}/chat/completions", json=body, headers=self._headers(), timeout=timeout)
            resp.raise_for_status()
        except requests.RequestException as exc:
            logger.warning("OpenAI-compat %s request failed: %s", self.name, exc)
            # never log the key
            raise RuntimeError(f"{self.name} request failed: {exc}") from exc
        try:
            return resp.json()["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError) as exc:
            raise RuntimeError(f"{self.name} returned unexpected response") from exc

    def complete_json(self, prompt: str, schema: dict, system: str | None = None) -> dict:
        messages = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt + "\n\nReturn strict JSON matching the requested schema. No markdown, no explanation."})
        text = self._chat(messages, temperature=0.4, response_format={"type": "json_object"})
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            start = text.find("{")
            end = text.rfind("}")
            if start != -1 and end > start:
                return json.loads(text[start:end + 1])
            raise ValueError(f"{self.name} did not return valid JSON")

    def chat(self, messages: list[dict], temperature: float = 0.7) -> str:
        return self._chat(messages, temperature=temperature)

    def embed(self, text: str) -> list[float]:
        # OpenAI-compatible embeddings endpoint
        try:
            resp = requests.post(f"{self.base_url}/embeddings", json={"model": self.model, "input": text}, headers=self._headers(), timeout=60)
            resp.raise_for_status()
        except requests.RequestException as exc:
            logger.warning("OpenAI-compat %s embed failed: %s", self.name, exc)
            raise RuntimeError(f"{self.name} embedding failed") from exc
        return resp.json()["data"][0]["embedding"]
