"""Notification API (PROMPT 26)."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app import models, schemas
from app.database import get_db
from app.services import notifications as svc
from app.services.notification_providers import get_all_available

router = APIRouter()


# ── CRUD ──────────────────────────────────────────────────────────────────────

@router.get("", response_model=list[schemas.NotificationOut])
def list_notifications(
    project_id: str | None = None,
    category: str | None = None,
    unread_only: bool = False,
    limit: int = 50,
    db: Session = Depends(get_db),
):
    rows = svc.list_notifications(
        db, project_id=project_id, category=category,
        unread_only=unread_only, limit=limit,
    )
    return [models.NodeSerializer.notification(n) for n in rows]


@router.get("/unread-count")
def notification_unread_count(
    project_id: str | None = None,
    db: Session = Depends(get_db),
):
    return {"count": svc.unread_count(db, project_id=project_id)}


@router.get("/{notification_id}", response_model=schemas.NotificationOut)
def get_notification(notification_id: str, db: Session = Depends(get_db)):
    n = db.get(models.Notification, notification_id)
    if not n:
        raise HTTPException(404, "Notification not found")
    return models.NodeSerializer.notification(n)


@router.post("/{notification_id}/read", response_model=schemas.NotificationOut)
def mark_notification_read(notification_id: str, db: Session = Depends(get_db)):
    n = svc.mark_read(db, notification_id)
    if not n:
        raise HTTPException(404, "Notification not found")
    return models.NodeSerializer.notification(n)


@router.post("/read-all")
def mark_all_notifications_read(
    project_id: str | None = None,
    db: Session = Depends(get_db),
):
    count = svc.mark_all_read(db, project_id=project_id)
    return {"marked_read": count}


@router.delete("/{notification_id}")
def delete_notification(notification_id: str, db: Session = Depends(get_db)):
    if not svc.delete_notification(db, notification_id):
        raise HTTPException(404, "Notification not found")
    return {"ok": True}


# ── Send ──────────────────────────────────────────────────────────────────────

@router.post("/send", response_model=schemas.NotificationOut)
def send_notification(body: schemas.NotificationSendRequest, db: Session = Depends(get_db)):
    """Create + dispatch a notification through the requested providers."""
    notification, results = svc.send_notification(
        db,
        title=body.title,
        body=body.body,
        category=body.category,
        project_id=body.project_id,
        node_id=body.node_id,
        url=body.url,
        icon=body.icon,
        tag=body.tag,
        providers=body.providers,
        payload=body.payload,
    )
    return models.NodeSerializer.notification(notification)


# ── Providers ─────────────────────────────────────────────────────────────────

@router.get("/providers/list")
def list_providers():
    """Return all registered notification providers and their availability."""
    from app.services.notification_providers import get_provider as gp, _PROVIDERS
    return [
        schemas.NotificationProviderOut(name=n, available=gp(n).is_available())
        for n in _PROVIDERS
    ]
