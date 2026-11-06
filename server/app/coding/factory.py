"""Coding provider factory: auto = opencode CLI if installed, else the app LLM."""
from functools import lru_cache
from typing import Optional

from app import config
from app.coding.base import CodingProvider


def _resolve() -> CodingProvider:
    mode = config.CODING_PROVIDER

    if mode == "opencode":
        from app.coding.opencode import OpenCodeCodingProvider
        return OpenCodeCodingProvider()

    if mode in ("llm", "mock"):
        from app.coding.llm import LLMCodingProvider
        return LLMCodingProvider()

    # auto: prefer the OpenCode CLI when it exists, else the configured LLM
    # (which itself falls back to the mock provider with zero keys).
    if config.OPENCODE_BIN:
        import shutil
        if shutil.which(config.OPENCODE_BIN):
            from app.coding.opencode import OpenCodeCodingProvider
            return OpenCodeCodingProvider()

    from app.coding.llm import LLMCodingProvider
    return LLMCodingProvider()


@lru_cache(maxsize=1)
def get_coding_provider() -> CodingProvider:
    return _resolve()


def coding_provider_info() -> dict:
    p = get_coding_provider()
    info = {"coding_provider": p.name, "coding_mode": config.CODING_PROVIDER}
    if p.name == "opencode":
        from app.coding.opencode import OpenCodeCodingProvider
        info["opencode_bin"] = getattr(p, "binary", None)
        info["opencode_available"] = getattr(p, "available", lambda: False)()
    return info