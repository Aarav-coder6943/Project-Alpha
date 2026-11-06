"""Baseline revision for Phase 1 (WP3).

The live project-alpha.db predates Alembic (created via create_all).
This baseline stamps the existing schema so 0002_bool_tz can run
incrementally. It intentionally does not alter tables: the existing
tables already exist, and app.database.init_db() keeps create_all
for fresh dev/test DBs. Run `alembic stamp 0001_baseline` on an
existing DB before upgrade, or `alembic upgrade head` which applies
0001 (no-op) then 0002.
"""
from alembic import op  # noqa: F401

revision = "0001_baseline"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    # No-op baseline: schema already exists in live DB.
    # Fresh DBs get tables from Base.metadata.create_all in database.py.
    pass


def downgrade() -> None:
    pass
