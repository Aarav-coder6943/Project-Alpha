"""Study Plan router (PROMPT 28)."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app import models, schemas
from app.database import get_db
from app.services import study_plan

router = APIRouter()


@router.post("/generate", response_model=schemas.StudyPlanResponse)
def generate_study_plan(body: schemas.StudyPlanRequest, db: Session = Depends(get_db)):
    """Generate a hierarchical study plan from exam date, available time,
    study material, and current knowledge level."""
    if not body.text.strip() and not body.source_node_ids:
        raise HTTPException(400, "Provide study material (text or source nodes)")
    if not body.exam_date:
        raise HTTPException(400, "Exam date is required")
    if body.available_hours_per_day <= 0:
        raise HTTPException(400, "Available hours per day must be positive")
    try:
        return study_plan.generate_study_plan(
            db,
            body.project_id,
            body.exam_date,
            body.available_hours_per_day,
            body.source_node_ids,
            body.text,
            body.current_knowledge,
            body.subjects,
        )
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        raise HTTPException(500, f"AI error: {e}")


@router.get("/schedule/{project_id}")
def get_study_schedule(project_id: str, db: Session = Depends(get_db)):
    """Get the study schedule for a project (daily breakdown)."""
    project = db.get(models.Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")

    # Find the goal node (exam) and gather schedule info
    goal = (
        db.query(models.Node)
        .filter(
            models.Node.project_id == project_id,
            models.Node.node_type == "Goal",
        )
        .order_by(models.Node.created_at.desc())
        .first()
    )

    if not goal:
        raise HTTPException(404, "No study plan found. Generate one first.")

    meta = goal.meta or {}
    exam_date = meta.get("exam_date", "")
    days_until_exam = meta.get("days_until_exam", 0)
    total_hours = meta.get("total_study_hours", 0)

    # Get all study plan nodes
    nodes = (
        db.query(models.Node)
        .filter(
            models.Node.project_id == project_id,
            models.Node.meta["ai_generated"].as_bool() == True,  # noqa: E712
        )
        .all()
    )

    # Get reminders for this plan
    reminders = (
        db.query(models.Reminder)
        .filter(
            models.Reminder.project_id == project_id,
            models.Reminder.node_id == goal.id,
        )
        .order_by(models.Reminder.remind_at)
        .all()
    )

    # Group reminders by date
    daily_schedule = {}
    for r in reminders:
        if r.remind_at:
            date_str = r.remind_at.strftime("%Y-%m-%d")
            if date_str not in daily_schedule:
                daily_schedule[date_str] = []
            daily_schedule[date_str].append({
                "reminder_id": r.id,
                "title": r.title,
                "message": r.message,
                "time": r.remind_at.strftime("%H:%M"),
                "completed": r.completed_at is not None,
            })

    return {
        "project_id": project_id,
        "exam_date": exam_date,
        "days_until_exam": days_until_exam,
        "total_study_hours": total_hours,
        "nodes_count": len(nodes),
        "reminders_count": len(reminders),
        "daily_schedule": daily_schedule,
    }
