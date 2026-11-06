"""BYOK provider config service.

Stores provider keys/models in the `settings` DB table (keys never logged,
never committed, never returned in full). Choice: DB table over editing
server/.env — .env is already git-ignored and single-file, but requires
restart + file locking; DB allows runtime UI edits and masked GET.
Env values remain fallback defaults.
"""
from __future__ import annotations

import logging

from sqlalchemy.orm import Session

from app import models

logger = logging.getLogger(__name__)

PROVIDERS = {
    "gemini": {"label": "Gemini", "needs_key": True, "fields": ["api_key", "model"], "defaults": {"model": "gemini-2.0-flash"}},
    "groq": {"label": "Groq", "needs_key": True, "fields": ["api_key", "base_url", "model"], "defaults": {"base_url": "https://api.groq.com/openai/v1", "model": "llama-3.3-70b-versatile"}},
    "openrouter": {"label": "OpenRouter", "needs_key": True, "fields": ["api_key", "base_url", "model"], "defaults": {"base_url": "https://openrouter.ai/api/v1", "model": "openrouter/free"}},
    "openai": {"label": "OpenAI", "needs_key": True, "fields": ["api_key", "base_url", "model"], "defaults": {"base_url": "https://api.openai.com/v1", "model": "gpt-4o-mini"}},
    "openai-compatible": {"label": "Custom OpenAI-compatible", "needs_key": True, "fields": ["api_key", "base_url", "model"], "defaults": {"base_url": "", "model": ""}},
    "ollama": {"label": "Ollama (local)", "needs_key": False, "fields": ["base_url", "model"], "defaults": {"base_url": "http://localhost:11434", "model": "llama3.1"}},
    "mock": {"label": "Mock (offline)", "needs_key": False, "fields": [], "defaults": {}},
}


def _key(provider: str, field: str) -> str:
    return f"provider:{provider}:{field}"


def get_setting(db: Session, key: str, default: str = "") -> str:
    row = db.get(models.Setting, key)
    if row is None:
        return default
    return row.value or default


def set_setting(db: Session, key: str, value: str) -> None:
    row = db.get(models.Setting, key)
    if row is None:
        db.add(models.Setting(key=key, value=value))
    else:
        row.value = value


def mask(value: str) -> str:
    if not value:
        return ""
    if len(value) <= 4:
        return "••••"
    return f"{value[:4]}••••{value[-3:]}"


def get_provider_config(db: Session, provider: str) -> dict:
    meta = PROVIDERS.get(provider, {})
    cfg = {"provider": provider, "label": meta.get("label", provider)}
    for f in ("api_key", "base_url", "model"):
        cfg[f] = get_setting(db, _key(provider, f), meta.get("defaults", {}).get(f, ""))
    # env fallback if DB empty
    if not cfg.get("api_key"):
        try:
            from app.config import get_settings
            s = get_settings()
            env_map = {
                ("gemini", "api_key"): s.gemini_api_key,
                ("groq", "api_key"): s.groq_api_key,
                ("openrouter", "api_key"): s.openrouter_api_key,
                ("openai", "api_key"): s.openai_api_key,
                ("openai-compatible", "api_key"): s.openai_compatible_api_key,
            }
            cfg["api_key"] = env_map.get((provider, "api_key"), "")
            if provider == "groq" and not str(db.get(models.Setting, _key(provider, "base_url"))).strip():
                cfg["base_url"] = cfg["base_url"] or s.groq_base_url
            if provider == "gemini" and not cfg.get("base_url"):
                cfg["base_url"] = ""
        except Exception:
            pass
    return cfg


def list_providers(db: Session) -> list[dict]:
    out = []
    for name in PROVIDERS:
        cfg = get_provider_config(db, name)
        out.append({
            "provider": name,
            "label": cfg["label"],
            "has_key": bool(cfg.get("api_key")),
            "masked_key": mask(cfg.get("api_key", "")),
            "base_url": cfg.get("base_url", ""),
            "model": cfg.get("model", ""),
        })
    return out


def save_provider(db: Session, provider: str, data: dict) -> dict:
    if provider not in PROVIDERS:
        raise ValueError(f"Unknown provider '{provider}'")
    for field in ("api_key", "base_url", "model"):
        if field in data and data[field] is not None:
            v = str(data[field]).strip()
            # keep keys out of logs — do not log values
            set_setting(db, _key(provider, field), v)
    db.commit()
    logger.info("Provider %s settings saved (values not logged)", provider)
    return get_provider_config(db, provider)


def delete_provider(db: Session, provider: str) -> None:
    for field in ("api_key", "base_url", "model"):
        row = db.get(models.Setting, _key(provider, field))
        if row:
            db.delete(row)
    db.commit()


def get_active(db: Session) -> str:
    return get_setting(db, "provider:active", "auto")


def set_active(db: Session, provider: str) -> str:
    if provider not in PROVIDERS and provider != "auto":
        raise ValueError(f"Unknown provider '{provider}'")
    set_setting(db, "provider:active", provider)
    db.commit()
    return provider
