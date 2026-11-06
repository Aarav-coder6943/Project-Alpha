"""Study project router (PROMPT 27)."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app import schemas
from app.database import get_db
from app.services import study

router = APIRouter()


@router.post("/generate", response_model=schemas.StudyGenerateResponse)
def generate_study_materials(body: schemas.StudyGenerateRequest, db: Session = Depends(get_db)):
    """Generate study materials from source material or raw text."""
    if not body.text.strip() and not body.source_node_ids:
        raise HTTPException(400, "Provide source material nodes or text to process")
    if not body.generate:
        raise HTTPException(400, "Select at least one section to generate")
    for g in body.generate:
        if g not in schemas.STUDY_SECTIONS:
            raise HTTPException(400, f"Unknown section '{g}'. Allowed: {', '.join(schemas.STUDY_SECTIONS)}")
    try:
        return study.generate_study_material(
            db, body.project_id, body.source_node_ids, body.text, body.generate,
        )
    except ValueError as e:
        raise HTTPException(404, str(e))
    except Exception as e:
        raise HTTPException(500, f"AI error: {e}")


@router.post("/flashcard/{node_id}/review")
def review_flashcard(
    node_id: str,
    body: schemas.FlashcardReviewRequest,
    db: Session = Depends(get_db),
):
    """Record a flashcard review using SM-2 spaced repetition."""
    try:
        return study.review_flashcard(db, node_id, body.quality, body.time_spent_seconds)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        raise HTTPException(500, f"Error: {e}")


@router.get("/progress/{project_id}", response_model=schemas.StudyProgressOut)
def get_study_progress(project_id: str, db: Session = Depends(get_db)):
    """Get study progress stats for a project."""
    try:
        return study.get_study_progress(db, project_id)
    except ValueError as e:
        raise HTTPException(404, str(e))
