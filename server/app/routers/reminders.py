import logging
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app import models, schemas
from app.database import get_db

logger = logging.getLogger(__name__)
router = APIRouter()


def _now() -> datetime:
    return datetime.now(UTC)


def _parse(s: str) -> datetime:
    dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt


@router.post("", response_model=schemas.ReminderOut)
def create_reminder(body: schemas.ReminderCreate, db: Session = Depends(get_db)):
    if not db.get(models.Project, body.project_id):
        raise HTTPException(404, "Project not found")
    if body.node_id and not db.get(models.Node, body.node_id):
        raise HTTPException(404, "Node not found")
    if body.recurrence not in schemas.RECURRENCE_OPTIONS:
        raise HTTPException(400, f"recurrence must be one of {schemas.RECURRENCE_OPTIONS}")
    try:
        remind_at = _parse(body.remind_at)
    except ValueError:
        raise HTTPException(400, "Invalid remind_at datetime format")
    reminder = models.Reminder(
        project_id=body.project_id,
        node_id=body.node_id,
        title=body.title,
        message=body.message,
        remind_at=remind_at,
        recurrence=body.recurrence,
        is_active=True,
    )
    db.add(reminder)
    db.commit()
    db.refresh(reminder)
    return models.NodeSerializer.reminder(reminder)


@router.get("")
def list_reminders(
    project_id: str | None = None,
    active_only: bool = False,
    db: Session = Depends(get_db),
):
    q = db.query(models.Reminder)
    if project_id:
        q = q.filter(models.Reminder.project_id == project_id)
    if active_only:
        q = q.filter(models.Reminder.is_active == True)  # noqa: E712
    reminders = q.order_by(models.Reminder.remind_at.asc()).all()
    return [models.NodeSerializer.reminder(r) for r in reminders]


@router.get("/{reminder_id}", response_model=schemas.ReminderOut)
def get_reminder(reminder_id: str, db: Session = Depends(get_db)):
    reminder = db.get(models.Reminder, reminder_id)
    if not reminder:
        raise HTTPException(404, "Reminder not found")
    return models.NodeSerializer.reminder(reminder)


@router.patch("/{reminder_id}", response_model=schemas.ReminderOut)
def patch_reminder(reminder_id: str, body: schemas.ReminderPatch, db: Session = Depends(get_db)):
    reminder = db.get(models.Reminder, reminder_id)
    if not reminder:
        raise HTTPException(404, "Reminder not found")
    data = body.model_dump(exclude_unset=True)
    for key, value in data.items():
        if key == "remind_at" and value is not None:
            try:
                value = _parse(value)
            except ValueError:
                raise HTTPException(400, "Invalid remind_at datetime format")
        setattr(reminder, key, value)
    db.commit()
    db.refresh(reminder)
    return models.NodeSerializer.reminder(reminder)


@router.post("/{reminder_id}/complete", response_model=schemas.ReminderOut)
def complete_reminder(reminder_id: str, db: Session = Depends(get_db)):
    reminder = db.get(models.Reminder, reminder_id)
    if not reminder:
        raise HTTPException(404, "Reminder not found")
    reminder.completed_at = _now()
    if reminder.recurrence == "none":
        reminder.is_active = False
    else:
        from dateutil.relativedelta import relativedelta
        next_time = reminder.remind_at
        if next_time.tzinfo is None:
            next_time = next_time.replace(tzinfo=UTC)
        now = _now()
        if reminder.recurrence == "daily":
            while next_time <= now:
                next_time += relativedelta(days=1)
        elif reminder.recurrence == "weekly":
            while next_time <= now:
                next_time += relativedelta(weeks=1)
        elif reminder.recurrence == "monthly":
            while next_time <= now:
                next_time += relativedelta(months=1)
        elif reminder.recurrence == "yearly":
            while next_time <= now:
                next_time += relativedelta(years=1)
        reminder.remind_at = next_time
        reminder.completed_at = None
    db.commit()
    db.refresh(reminder)
    return models.NodeSerializer.reminder(reminder)


@router.post("/{reminder_id}/dismiss", response_model=schemas.ReminderOut)
def dismiss_reminder(reminder_id: str, db: Session = Depends(get_db)):
    reminder = db.get(models.Reminder, reminder_id)
    if not reminder:
        raise HTTPException(404, "Reminder not found")
    reminder.is_active = False
    db.commit()
    db.refresh(reminder)
    return models.NodeSerializer.reminder(reminder)


@router.delete("/{reminder_id}")
def delete_reminder(reminder_id: str, db: Session = Depends(get_db)):
    reminder = db.get(models.Reminder, reminder_id)
    if not reminder:
        raise HTTPException(404, "Reminder not found")
    db.delete(reminder)
    db.commit()
    return {"ok": True}
