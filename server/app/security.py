"""Local-first auth: Bearer token enforced only when API_TOKEN is set.

Default empty token = open local mode (zero-config start.bat flow preserved).
When API_TOKEN is configured (via .env API_TOKEN or Settings UI), every
API route requires `Authorization: Bearer <token>` (or `X-API-Token`).
Health endpoint is exempt (handled in main.py, dependency not applied).
"""
from fastapi import Header, HTTPException, Query


def _get_token() -> str:
    try:
        from app.config import get_settings
        return (get_settings().api_token or "").strip()
    except Exception:
        return ""


def _check(provided: str | None) -> None:
    expected = _get_token()
    if not expected:
        return  # local open mode — no token configured
    if not provided or provided.strip() != expected:
        raise HTTPException(401, "Unauthorized — Bearer token required")


def require_auth(
    authorization: str | None = Header(default=None),
    x_api_token: str | None = Header(default=None),
):
    provided = x_api_token
    if authorization and authorization.lower().startswith("bearer "):
        provided = authorization.split(" ", 1)[1].strip()
    _check(provided)


def require_auth_for_download(token: str | None = Query(default=None)):
    if token:
        _check(token)
    else:
        _check(None)
