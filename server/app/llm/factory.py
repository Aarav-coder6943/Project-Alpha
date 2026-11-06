"""Provider factory: auto = active BYOK (DB) > gemini > groq > openrouter > ollama > mock."""
import logging
from functools import lru_cache

import requests

from app.config import get_settings
from app.llm.base import LLMProvider

logger = logging.getLogger(__name__)


def _db_active(db=None) -> str:
    try:
        from app.services import providers as prov
        if db is not None:
            return prov.get_active(db)
        from app.database import SessionLocal
        with SessionLocal() as s:
            return prov.get_active(s)
    except Exception:
        return ""


def _db_cfg(provider: str) -> dict:
    try:
        from app.services import providers as prov
        from app.database import SessionLocal
        with SessionLocal() as s:
            return prov.get_provider_config(s, provider)
    except Exception:
        return {}


def _resolve() -> tuple[str, LLMProvider]:
    s = get_settings()
    mode = (s.llm_provider or "auto").lower()
    active = _db_active()

    # Explicit active provider (BYOK) wins when set and configured
    if active and active != "auto":
        p = _make(active, s)
        if p is not None:
            return active, p

    if mode in ("gemini", "auto"):
        keys = [k.strip() for k in s.gemini_keys.replace("\n", ",").split(",") if k.strip()]
        if s.gemini_api_key and s.gemini_api_key not in keys:
            keys.append(s.gemini_api_key)
        # BYOK DB gemini key
        if not keys:
            cfg = _db_cfg("gemini")
            if cfg.get("api_key"):
                keys = [cfg["api_key"]]
        if keys:
            from app.llm.gemini import GeminiProvider
            return "gemini", GeminiProvider(keys)

    for name in ("groq", "openrouter", "openai", "openai-compatible"):
        env_key = {"groq": s.groq_api_key, "openrouter": s.openrouter_api_key, "openai": s.openai_api_key, "openai-compatible": s.openai_compatible_api_key}[name]
        cfg = _db_cfg(name)
        if cfg.get("api_key") or env_key:
            p = _make(name, s)
            if p is not None:
                return name, p

    if mode in ("ollama", "auto"):
        from app.llm.ollama import OllamaProvider
        cfg = _db_cfg("ollama")
        host = cfg.get("base_url") or s.ollama_host
        p = OllamaProvider(host)
        try:
            if p._available():
                return "ollama", p
        except Exception:
            logger.warning("Ollama availability check failed — falling back to mock", exc_info=True)

    from app.llm.mock import MockProvider
    return "mock", MockProvider()


def _make(name: str, s):
    from app.llm.openai_compat import OpenAICompatProvider
    cfg = _db_cfg(name)
    if name == "groq":
        base = cfg.get("base_url") or s.groq_base_url
        key = cfg.get("api_key") or s.groq_api_key
        model = cfg.get("model") or s.groq_model
        if key:
            return OpenAICompatProvider("groq", base, key, model)
    if name == "openrouter":
        base = cfg.get("base_url") or s.openrouter_base_url
        key = cfg.get("api_key") or s.openrouter_api_key
        model = cfg.get("model") or s.openrouter_model
        if key:
            return OpenAICompatProvider("openrouter", base, key, model)
    if name == "openai":
        base = cfg.get("base_url") or s.openai_base_url
        key = cfg.get("api_key") or s.openai_api_key
        model = cfg.get("model") or s.openai_model
        if key:
            return OpenAICompatProvider("openai", base, key, model)
    if name == "openai-compatible":
        base = cfg.get("base_url") or s.openai_compatible_base_url
        key = cfg.get("api_key") or s.openai_compatible_api_key
        model = cfg.get("model") or s.openai_compatible_model
        if base and key:
            return OpenAICompatProvider("openai-compatible", base, key, model)
    if name == "gemini":
        keys = []
        if cfg.get("api_key"):
            keys.append(cfg["api_key"])
        keys += [k.strip() for k in s.gemini_keys.replace("\n", ",").split(",") if k.strip()]
        if s.gemini_api_key and s.gemini_api_key not in keys:
            keys.append(s.gemini_api_key)
        if keys:
            from app.llm.gemini import GeminiProvider
            return GeminiProvider(keys)
    if name == "mock":
        from app.llm.mock import MockProvider
        return MockProvider()
    return None


@lru_cache(maxsize=1)
def get_provider() -> LLMProvider:
    _, provider = _resolve()
    return provider


def refresh_provider() -> LLMProvider:
    get_provider.cache_clear()
    return get_provider()


def get_provider_info() -> dict:
    provider = get_provider()
    s = get_settings()
    info = {
        "provider": provider.name,
        "model": provider.model,
        "configured": s.llm_provider,
    }
    if provider.name == "gemini" and hasattr(provider, "key_count"):
        info["keys_configured"] = provider.key_count()
    return info


def ping_ollama(host: str) -> bool:
    try:
        return requests.get(f"{host.rstrip('/')}/api/tags", timeout=3).ok
    except requests.RequestException:
        return False
