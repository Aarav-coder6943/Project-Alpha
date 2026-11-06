import logging
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.config import get_settings
from app.models import Base

logger = logging.getLogger(__name__)


def _db_url() -> str:
    return get_settings().database_url


def make_engine(url: str | None = None):
    connect_args = {}
    if (url or _db_url()).startswith("sqlite"):
        connect_args = {"check_same_thread": False}
    return create_engine(url or _db_url(), connect_args=connect_args)


engine = make_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def init_db() -> None:
    server_dir = Path(__file__).resolve().parent.parent
    has_alembic = (server_dir / "alembic" / "env.py").exists()
    if has_alembic:
        logger.info("Alembic present — create_all skipped for existing DBs (dev/test use it)")
        # Fresh dev/test DBs still need tables until `alembic upgrade head` runs.
        # create_all is idempotent, so calling it is safe for new empty DBs.
        Base.metadata.create_all(bind=engine)
        return
    Base.metadata.create_all(bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
