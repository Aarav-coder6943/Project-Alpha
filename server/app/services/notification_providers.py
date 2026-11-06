"""Notification provider abstraction (PROMPT 26).

Architecture:
    NotificationProvider (ABC)
        ├── BrowserProvider    — browser Notification API (via frontend polling)
        ├── PushProvider       — (stub) Web Push / Firebase Cloud Messaging
        ├── MobileProvider     — (stub) native mobile push
        ├── EmailProvider      — (stub) SMTP / SendGrid / Resend
        └── WebhookProvider    — (stub) generic HTTP webhook

Only BrowserProvider is implemented today. The others are placeholder
stubs that log a warning and return False from `is_available()`. Adding a
new provider means:
    1. Subclass NotificationProvider
    2. Implement `send()` and `is_available()`
    3. Register it in `get_provider()`
"""

from __future__ import annotations

import logging
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any

logger = logging.getLogger(__name__)


# ── Value object ──────────────────────────────────────────────────────────────

@dataclass
class NotificationPayload:
    """Provider-agnostic notification payload."""

    title: str
    body: str
    category: str = "general"  # reminder | approval | task | general
    project_id: str | None = None
    node_id: str | None = None
    url: str | None = None  # deep-link the user should open
    icon: str | None = None
    tag: str | None = None  # dedup tag — browsers collapse same-tag notifications
    data: dict[str, Any] = field(default_factory=dict)


@dataclass
class NotificationResult:
    """Result of a send attempt."""

    success: bool
    provider: str
    message_id: str | None = None  # provider-specific message ID
    error: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)


# ── Abstract provider ─────────────────────────────────────────────────────────

class NotificationProvider(ABC):
    """Base class every notification provider must implement."""

    @property
    @abstractmethod
    def name(self) -> str:
        """Short identifier, e.g. 'browser', 'email', 'push'."""

    @abstractmethod
    def is_available(self) -> bool:
        """Return True if this provider can actually send right now.

        For browser notifications this checks whether the API exists.
        For email it would check SMTP credentials, etc.
        """

    @abstractmethod
    def send(self, payload: NotificationPayload) -> NotificationResult:
        """Send a single notification. Must never raise — return a
        NotificationResult with success=False on failure."""


# ── Browser provider ──────────────────────────────────────────────────────────

class BrowserProvider(NotificationProvider):
    """Delivers notifications through the browser Notification API.

    The server stores the notification in the database; the frontend polls
    ``GET /api/notifications?unread=true`` and calls
    ``window.Notification.requestPermission()`` / ``new Notification(...)``.

    This provider therefore only *records* the notification — actual display
    happens on the client.  `send()` always succeeds if the DB write works.
    """

    @property
    def name(self) -> str:
        return "browser"

    def is_available(self) -> bool:
        # The server-side piece is always "available" — the frontend decides
        # whether to show browser toasts or fall back to in-app toasts.
        return True

    def send(self, payload: NotificationPayload) -> NotificationResult:
        # In a real push setup we'd call web-push here.  For now the
        # notification is persisted by the service layer *before* this
        # method is called, so we just confirm success.
        logger.info(
            "Browser notification queued: %s — %s",
            payload.title,
            payload.body[:80],
        )
        return NotificationResult(success=True, provider=self.name)


# ── Stub providers (ready for future implementation) ──────────────────────────

class PushProvider(NotificationProvider):
    """Web Push / Firebase Cloud Messaging — stub."""

    @property
    def name(self) -> str:
        return "push"

    def is_available(self) -> bool:
        return False  # not configured yet

    def send(self, payload: NotificationPayload) -> NotificationResult:
        logger.warning("PushProvider is not implemented yet")
        return NotificationResult(success=False, provider=self.name, error="not_implemented")


class MobileProvider(NotificationProvider):
    """Native mobile push — stub."""

    @property
    def name(self) -> str:
        return "mobile"

    def is_available(self) -> bool:
        return False

    def send(self, payload: NotificationPayload) -> NotificationResult:
        logger.warning("MobileProvider is not implemented yet")
        return NotificationResult(success=False, provider=self.name, error="not_implemented")


class EmailProvider(NotificationProvider):
    """Email (SMTP / SendGrid / Resend) — stub."""

    @property
    def name(self) -> str:
        return "email"

    def is_available(self) -> bool:
        return False

    def send(self, payload: NotificationPayload) -> NotificationResult:
        logger.warning("EmailProvider is not implemented yet")
        return NotificationResult(success=False, provider=self.name, error="not_implemented")


class WebhookProvider(NotificationProvider):
    """Generic HTTP webhook — stub."""

    @property
    def name(self) -> str:
        return "webhook"

    def is_available(self) -> bool:
        return False

    def send(self, payload: NotificationPayload) -> NotificationResult:
        logger.warning("WebhookProvider is not implemented yet")
        return NotificationResult(success=False, provider=self.name, error="not_implemented")


# ── Registry ──────────────────────────────────────────────────────────────────

_PROVIDERS: dict[str, type[NotificationProvider]] = {
    "browser": BrowserProvider,
    "push": PushProvider,
    "mobile": MobileProvider,
    "email": EmailProvider,
    "webhook": WebhookProvider,
}

_instances: dict[str, NotificationProvider] = {}


def get_provider(name: str = "browser") -> NotificationProvider:
    """Get or create a singleton provider instance."""
    if name not in _instances:
        cls = _PROVIDERS.get(name)
        if cls is None:
            raise ValueError(f"Unknown notification provider: {name!r}")
        _instances[name] = cls()
    return _instances[name]


def get_all_available() -> list[NotificationProvider]:
    """Return all registered providers that are currently available."""
    return [get_provider(n) for n in _PROVIDERS if get_provider(n).is_available()]


def register_provider(name: str, cls: type[NotificationProvider]) -> None:
    """Register a custom provider at runtime (for plugins / tests)."""
    _PROVIDERS[name] = cls
