from datetime import UTC, datetime, timedelta


def _iso(dt):
    return dt.isoformat()


def test_create_reminder_tz_aware(client, project):
    dt = datetime.now(UTC) + timedelta(days=1)
    r = client.post("/api/reminders", json={"project_id": project.id, "title": "t", "message": "m", "remind_at": _iso(dt), "recurrence": "none"})
    assert r.status_code == 200
    data = r.json()
    assert data["is_active"] is True
    assert data["remind_at"] is not None


def test_create_reminder_bad_project(client):
    r = client.post("/api/reminders", json={"project_id": "nope", "title": "t", "remind_at": _iso(datetime.now(UTC))})
    assert r.status_code == 404


def test_create_reminder_bad_time(client, project):
    r = client.post("/api/reminders", json={"project_id": project.id, "title": "t", "remind_at": "not-a-date"})
    assert r.status_code == 400


def test_dismiss_makes_inactive(client, project):
    dt = datetime.now(UTC) + timedelta(days=1)
    c = client.post("/api/reminders", json={"project_id": project.id, "title": "t", "remind_at": _iso(dt)})
    rid = c.json()["id"]
    d = client.post(f"/api/reminders/{rid}/dismiss")
    assert d.json()["is_active"] is False


def test_models_bool_columns():
    from app.models import Reminder, Notification
    assert Reminder.__table__.c.is_active.type.__class__.__name__ == "Boolean"
    assert Notification.__table__.c.is_read.type.__class__.__name__ == "Boolean"


def test_now_tz_aware():
    from app.models import now
    assert now().tzinfo is not None
