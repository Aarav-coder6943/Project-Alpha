"""BYOK settings API — masked GET, save/delete/test. Never returns full keys."""
import logging

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.services import providers as svc

logger = logging.getLogger(__name__)
router = APIRouter()


class ProviderSave(BaseModel):
    api_key: str | None = None
    base_url: str | None = None
    model: str | None = None


class TestRequest(BaseModel):
    provider: str
    api_key: str | None = None
    base_url: str | None = None
    model: str | None = None


@router.get("/providers")
def list_providers(db: Session = Depends(get_db)):
    return {"providers": svc.list_providers(db)}


@router.get("/providers/{provider}")
def get_one(provider: str, db: Session = Depends(get_db)):
    if provider not in svc.PROVIDERS:
        raise HTTPException(404, "Unknown provider")
    cfg = svc.get_provider_config(db, provider)
    return {
        "provider": provider,
        "label": cfg["label"],
        "has_key": bool(cfg.get("api_key")),
        "masked_key": svc.mask(cfg.get("api_key", "")),
        "base_url": cfg.get("base_url", ""),
        "model": cfg.get("model", ""),
    }


@router.put("/providers/{provider}")
def save_one(provider: str, body: ProviderSave, db: Session = Depends(get_db)):
    try:
        svc.save_provider(db, provider, body.model_dump())
    except ValueError as e:
        raise HTTPException(404, str(e))
    cfg = svc.get_provider_config(db, provider)
    return {
        "provider": provider,
        "has_key": bool(cfg.get("api_key")),
        "masked_key": svc.mask(cfg.get("api_key", "")),
        "base_url": cfg.get("base_url", ""),
        "model": cfg.get("model", ""),
    }


@router.delete("/providers/{provider}")
def delete_one(provider: str, db: Session = Depends(get_db)):
    if provider not in svc.PROVIDERS:
        raise HTTPException(404, "Unknown provider")
    svc.delete_provider(db, provider)
    return {"ok": True}


@router.get("/active")
def get_active(db: Session = Depends(get_db)):
    return {"active": svc.get_active(db)}


@router.put("/active")
def put_active(body: dict, db: Session = Depends(get_db)):
    try:
        a = svc.set_active(db, str(body.get("active") or "auto"))
    except ValueError as e:
        raise HTTPException(400, str(e))
    return {"active": a}


@router.post("/test")
def test_provider(body: TestRequest, db: Session = Depends(get_db)):
    """Test a provider connection without persisting. Returns ok/failed + reason (never the key)."""
    if body.provider == "mock":
        return {"provider": "mock", "ok": True, "detail": "mock always available"}
    cfg = svc.get_provider_config(db, body.provider)
    if body.provider not in svc.PROVIDERS:
        return {"provider": body.provider, "ok": False, "detail": "unknown provider"}
    if body.provider == "ollama":
        base = body.base_url or cfg.get("base_url") or "http://localhost:11434"
        try:
            import requests
            r = requests.get(f"{base.rstrip('/')}/api/tags", timeout=3)
            return {"provider": "ollama", "ok": r.ok, "detail": "running" if r.ok else f"HTTP {r.status_code}"}
        except Exception as e:
            logger.warning("Ollama test failed: %s", e)
            return {"provider": "ollama", "ok": False, "detail": "not reachable"}
    api_key = (body.api_key or cfg.get("api_key") or "").strip()
    if not api_key:
        return {"provider": body.provider, "ok": False, "detail": "no api key configured"}
    base = body.base_url or cfg.get("base_url") or ""
    model = body.model or cfg.get("model") or ""
    if body.provider == "gemini":
        try:
            import requests
            r = requests.get("https://generativelanguage.googleapis.com/v1beta/models", params={"key": api_key}, timeout=8)
            return {"provider": "gemini", "ok": r.status_code == 200, "detail": "key accepted" if r.status_code == 200 else f"HTTP {r.status_code}"}
        except Exception as e:
            logger.warning("Gemini test failed: %s", e)
            return {"provider": "gemini", "ok": False, "detail": "not reachable"}
    if not base:
        return {"provider": body.provider, "ok": False, "detail": "base_url required"}
    try:
        import requests
        r = requests.get(f"{base.rstrip('/')}/models", headers={"Authorization": f"Bearer {api_key}"}, timeout=8)
        if r.ok:
            return {"provider": body.provider, "ok": True, "detail": "reachable; models endpoint ok"}
        # chat endpoint check with tiny payload if models not implemented
        r2 = requests.post(f"{base.rstrip('/')}/chat/completions", json={"model": model or "x", "messages": [{"role": "user", "content": "ping"}], "max_tokens": 1},
                           headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}, timeout=8)
        return {"provider": body.provider, "ok": r2.status_code in (200, 400), "detail": f"HTTP {r2.status_code}"}
    except Exception as e:
        logger.warning("Provider test failed for %s: %s", body.provider, e)
        return {"provider": body.provider, "ok": False, "detail": "not reachable"}
