"""Project Alpha configuration — pydantic-settings (WP7) + BYOK keys.

Validated settings with fail-fast on invalid types. Module-level
constants are kept for backward compatibility with existing imports;
new code should use get_settings().
"""
import os
from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


def _resolve_env_file() -> str:
    # server/.env is one level above server/app/
    base = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(base, ".env")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=_resolve_env_file(), extra="ignore")

    # AI provider selection
    llm_provider: str = Field(default="auto")
    # Gemini
    gemini_api_key: str = Field(default="")
    gemini_keys: str = Field(default="")
    gemini_model: str = Field(default="gemini-2.0-flash")
    gemini_embedding_model: str = Field(default="gemini-embedding-001")
    # Groq (OpenAI-compatible)
    groq_api_key: str = Field(default="")
    groq_base_url: str = Field(default="https://api.groq.com/openai/v1")
    groq_model: str = Field(default="llama-3.3-70b-versatile")
    # OpenRouter (OpenAI-compatible)
    openrouter_api_key: str = Field(default="")
    openrouter_base_url: str = Field(default="https://openrouter.ai/api/v1")
    openrouter_model: str = Field(default="openrouter/free")
    # OpenAI
    openai_api_key: str = Field(default="")
    openai_base_url: str = Field(default="https://api.openai.com/v1")
    openai_model: str = Field(default="gpt-4o-mini")
    # OpenAI-compatible custom (BYOK)
    openai_compatible_api_key: str = Field(default="")
    openai_compatible_base_url: str = Field(default="")
    openai_compatible_model: str = Field(default="")
    # Ollama
    ollama_host: str = Field(default="http://localhost:11434")
    ollama_model: str = Field(default="llama3.1")
    ollama_embedding_model: str = Field(default="nomic-embed-text")
    # Coding
    coding_provider: str = Field(default="auto")
    opencode_bin: str = Field(default="opencode")
    opencode_workdir: str = Field(default="")
    opencode_timeout: int = Field(default=900, gt=0)
    # App
    database_url: str = Field(default="sqlite:///./project-alpha.db")
    api_token: str = Field(default="")
    cors_origins: str = Field(default="http://127.0.0.1:3000,http://localhost:3000,http://127.0.0.1:8000,http://localhost:8000")
    max_upload_mb: int = Field(default=50, gt=0)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    settings = Settings()
    return settings


# --- Backward-compat constants (derived from settings) ---
_s = get_settings()

LLM_PROVIDER: str = _s.llm_provider.lower()
GEMINI_API_KEY: str = _s.gemini_api_key
GEMINI_KEYS: list[str] = [
    k.strip()
    for k in _s.gemini_keys.replace("\n", ",").split(",")
    if k.strip()
]
GEMINI_MODEL: str = _s.gemini_model
GEMINI_EMBEDDING_MODEL: str = _s.gemini_embedding_model
OLLAMA_HOST: str = _s.ollama_host
OLLAMA_MODEL: str = _s.ollama_model
OLLAMA_EMBEDDING_MODEL: str = _s.ollama_embedding_model
CODING_PROVIDER: str = _s.coding_provider.lower()
OPENCODE_BIN: str = _s.opencode_bin
OPENCODE_WORKDIR: str = _s.opencode_workdir
OPENCODE_TIMEOUT: int = _s.opencode_timeout
DATABASE_URL: str = _s.database_url
API_TOKEN: str = _s.api_token
GROQ_API_KEY: str = _s.groq_api_key
GROQ_BASE_URL: str = _s.groq_base_url
GROQ_MODEL: str = _s.groq_model
OPENROUTER_API_KEY: str = _s.openrouter_api_key
OPENROUTER_BASE_URL: str = _s.openrouter_base_url
OPENROUTER_MODEL: str = _s.openrouter_model
OPENAI_API_KEY: str = _s.openai_api_key
OPENAI_BASE_URL: str = _s.openai_base_url
OPENAI_MODEL: str = _s.openai_model
OPENAI_COMPATIBLE_API_KEY: str = _s.openai_compatible_api_key
OPENAI_COMPATIBLE_BASE_URL: str = _s.openai_compatible_base_url
OPENAI_COMPATIBLE_MODEL: str = _s.openai_compatible_model
MAX_UPLOAD_MB: int = _s.max_upload_mb
