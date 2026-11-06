import json

import requests

from app.config import GEMINI_EMBEDDING_MODEL, GEMINI_MODEL
from app.llm.base import LLMProvider

BASE = "https://generativelanguage.googleapis.com/v1beta/models"

# HTTP statuses / API error statuses that mean "this key is out of quota or invalid"
# -> rotate to the next key and retry.
QUOTA_STATUSES = {"RESOURCE_EXHAUSTED", "PERMISSION_DENIED", "UNAUTHENTICATED", "API_KEY_INVALID"}


class GeminiProvider(LLMProvider):
    name = "gemini"
    model = GEMINI_MODEL

    def __init__(self, keys: list[str]):
        self.keys = [k.strip() for k in keys if k.strip()]
        if not self.keys:
            raise ValueError("No Gemini API keys configured")
        self._idx = 0
        self._failures: dict[int, int] = {}

    # ---------------- key rotation ----------------

    def current_key_index(self) -> int:
        return self._idx

    def key_count(self) -> int:
        return len(self.keys)

    def key_failures(self) -> dict:
        return dict(self._failures)

    @staticmethod
    def _rotatable(resp: requests.Response) -> bool:
        if resp.status_code in (429, 503):
            return True
        if resp.status_code in (400, 401, 403):
            try:
                status = resp.json().get("error", {}).get("status", "")
            except Exception:
                status = ""
            return status in QUOTA_STATUSES
        return False

    def _request(self, url: str, payload: dict, timeout: int = 120) -> requests.Response:
        """POST with automatic key rotation on quota errors."""
        attempts = len(self.keys)
        for attempt in range(attempts):
            idx = self._idx
            key = self.keys[idx]
            resp = requests.post(url, params={"key": key}, json=payload, timeout=timeout)
            if resp.status_code == 200:
                self._failures.pop(idx, None)
                return resp
            if self._rotatable(resp):
                self._failures[idx] = self._failures.get(idx, 0) + 1
                self._idx = (idx + 1) % attempts  # rotate to the next key
                continue
            resp.raise_for_status()
        raise RuntimeError(
            f"All {attempts} Gemini API keys are exhausted (rate limit). "
            "Add more keys to GEMINI_KEYS in server/.env."
        )

    # ---------------- generation ----------------

    def _generate(self, contents: list[dict], generation_config: dict) -> str:
        resp = self._request(
            f"{BASE}/{self.model}:generateContent",
            {"contents": contents, "generationConfig": generation_config},
        )
        data = resp.json()
        try:
            return data["candidates"][0]["content"]["parts"][0]["text"]
        except (KeyError, IndexError, TypeError):
            try:
                reason = data["promptFeedback"]["blockReason"]
                raise RuntimeError(f"Gemini blocked request: {reason}")
            except KeyError:
                raise RuntimeError(f"Gemini returned empty content: {data}")

    def complete_json(self, prompt: str, schema: dict, system: str | None = None) -> dict:
        contents = []
        if system:
            contents.append({"role": "user", "parts": [{"text": system}]})
            contents.append({"role": "model", "parts": [{"text": "Understood. I will follow those rules."}]})
        contents.append({"role": "user", "parts": [{"text": prompt}]})

        config = {
            "responseMimeType": "application/json",
            "responseSchema": schema,
            "temperature": 0.4,
        }
        try:
            text = self._generate(contents, config)
        except Exception:
            # fall back to plain JSON text if the schema is rejected
            config = {"responseMimeType": "application/json", "temperature": 0.4}
            text = self._generate(contents, config)
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            start = text.find("{")
            end = text.rfind("}")
            if start != -1 and end > start:
                return json.loads(text[start : end + 1])
            raise ValueError(f"Gemini did not return valid JSON: {text[:500]}")

    def chat(self, messages: list[dict], temperature: float = 0.7) -> str:
        contents = []
        for m in messages:
            role = "model" if m.get("role") == "assistant" else m.get("role", "user")
            contents.append({"role": role, "parts": [{"text": m.get("content", "")}]})
        return self._generate(contents, {"temperature": temperature})

    def embed(self, text: str) -> list[float]:
        resp = self._request(
            f"{BASE}/{GEMINI_EMBEDDING_MODEL}:embedContent",
            {"content": {"parts": [{"text": text}]}},
            timeout=60,
        )
        return resp.json()["embedding"]["values"]