"""Notification service (PROMPT 26).

Central place to create, query, and send notifications. Every notification
is first persisted to the DB, then dispatched through the requested
provider pipeline.  This keeps a full audit trail regardless of whether
the provider actually delivered the message.
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app import models
from app.services.notification_providers import (
    NotificationPayload,
    NotificationResult,
    get_provider,
    get_all_available,
)

logger = logging.getLogger(__name__)


def create_notification(
    db: Session,
    *,
    title: str,
    body: str = "",
    category: str = "general",
    project_id: str | None = None,
    node_id: str | None = None,
    url: str | None = None,
    icon: str | None = None,
    tag: str | None = None,
    payload: dict | None = None,
) -> models.Notification:
    """Persist a notification record (does NOT send it)."""
    n = models.Notification(
        project_id=project_id,
        node_id=node_id,
        category=category,
        title=title,
        body=body,
        url=url,
        icon=icon,
        tag=tag,
        payload=payload or {},
    )
    db.add(n)
    db.commit()
    db.refresh(n)
    return n


def send_notification(
    db: Session,
    *,
    title: str,
    body: str = "",
    category: str = "general",
    project_id: str | None = None,
    node_id: str | None = None,
    url: str | None = None,
    icon: str | None = None,
    tag: str | None = None,
    providers: list[str] | None = None,
    payload: dict | None = None,
) -> tuple[models.Notification, list[NotificationResult]]:
    """Create + send a notification through the specified providers.

    Returns the persisted Notification and a list of results (one per provider).
    """
    notification = create_notification(
        db,
        title=title,
        body=body,
        category=category,
        project_id=project_id,
        node_id=node_id,
        url=url,
        icon=icon,
        tag=tag,
        payload=payload,
    )

    np = NotificationPayload(
        title=title,
        body=body,
        category=category,
        project_id=project_id,
        node_id=node_id,
        url=url,
        icon=icon,
        tag=tag,
        data=payload or {},
    )

    target_providers = providers or ["browser"]
    results: list[NotificationResult] = []
    for name in target_providers:
        try:
            provider = get_provider(name)
            if provider.is_available():
                results.append(provider.send(np))
            else:
                results.append(NotificationResult(
                    success=False, provider=name, error="provider_unavailable",
                ))
        except Exception as exc:
            logger.exception("Notification provider %s failed", name)
            results.append(NotificationResult(success=False, provider=name, error=str(exc)))

    return notification, results


def list_notifications(
    db: Session,
    *,
    project_id: str | None = None,
    category: str | None = None,
    unread_only: bool = False,
    limit: int = 50,
) -> list[models.Notification]:
    """Query notifications, newest first."""
    q = db.query(models.Notification)
    if project_id:
        q = q.filter(models.Notification.project_id == project_id)
    if category:
        q = q.filter(models.Notification.category == category)
    if unread_only:
        q = q.filter(models.Notification.is_read == False)
    return q.order_by(models.Notification.created_at.desc()).limit(limit).all()


def mark_read(db: Session, notification_id: str) -> models.Notification | None:
    n = db.get(models.Notification, notification_id)
    if not n:
        return None
    if not n.is_read:
        n.is_read = True
        n.read_at = datetime.now(UTC)
        db.commit()
        db.refresh(n)
    return n


def mark_all_read(db: Session, project_id: str | None = None) -> int:
    """Mark all unread notifications as read. Returns count updated."""
    q = db.query(models.Notification).filter(models.Notification.is_read == False)
    if project_id:
        q = q.filter(models.Notification.project_id == project_id)
    rows = q.all()
    now = datetime.now(UTC)
    for n in rows:
        n.is_read = True
        n.read_at = now
    db.commit()
    return len(rows)


def unread_count(db: Session, project_id: str | None = None) -> int:
    q = db.query(models.Notification).filter(models.Notification.is_read == False)
    if project_id:
        q = q.filter(models.Notification.project_id == project_id)
    return q.count()


def delete_notification(db: Session, notification_id: str) -> bool:
    n = db.get(models.Notification, notification_id)
    if not n:
        return False
    db.delete(n)
    db.commit()
    return True


# ── Convenience helpers (called from other services) ──────────────────────────

def notify_reminder_fired(
    db: Session, reminder: models.Reminder
) -> models.Notification | None:
    """Send a notification when a reminder fires."""
    _, results = send_notification(
        db,
        title=reminder.title,
        body=reminder.message or f"Reminder: {reminder.title}",
        category="reminder",
        project_id=reminder.project_id,
        node_id=reminder.node_id,
        tag=f"reminder-{reminder.id}",
    )
    return _first_success(results)


def notify_approval_pending(
    db: Session, approval: models.Approval
) -> models.Notification | None:
    """Notify that an AI action is awaiting approval."""
    _, results = send_notification(
        db,
        title="Approval needed",
        body=approval.title,
        category="approval",
        project_id=approval.project_id,
        node_id=approval.node_id,
        tag=f"approval-{approval.id}",
    )
    return _first_success(results)


def notify_task_completed(
    db: Session, node: models.Node
) -> models.Notification | None:
    """Notify when a task is marked done."""
    _, results = send_notification(
        db,
        title="Task completed",
        body=node.title,
        category="task",
        project_id=node.project_id,
        node_id=node.id,
        tag=f"task-done-{node.id}",
    )
    return _first_success(results)


def _first_success(results: list[NotificationResult]) -> models.Notification | None:
    """Helper — not used externally; returns None (kept for type consistency)."""
    return None
