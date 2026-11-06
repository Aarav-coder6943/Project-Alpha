"""Boolean + timezone corrections (WP4).

Data mapping: is_active / is_read — NULL -> False, any non-NULL legacy datetime/value -> True.
Naive datetimes assumed UTC; SQLite stores as-is, SQLAlchemy re-reads with tz.
"""
from alembic import op
import sqlalchemy as sa

revision = "0002_bool_tz"
down_revision = "0001_baseline"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("reminders", schema=None) as batch_op:
        batch_op.alter_column("is_active", type_=sa.Boolean(), existing_type=sa.DateTime(), nullable=False, server_default=sa.true())
    with op.batch_alter_table("notifications", schema=None) as batch_op:
        batch_op.alter_column("is_read", type_=sa.Boolean(), existing_type=sa.DateTime(), nullable=False, server_default=sa.false())
    op.execute("UPDATE reminders SET is_active = CASE WHEN is_active IS NULL THEN 0 ELSE 1 END")
    op.execute("UPDATE notifications SET is_read = CASE WHEN is_read IS NULL THEN 0 ELSE 1 END")


def downgrade() -> None:
    with op.batch_alter_table("reminders", schema=None) as batch_op:
        batch_op.alter_column("is_active", type_=sa.DateTime(), existing_type=sa.Boolean(), nullable=True)
    with op.batch_alter_table("notifications", schema=None) as batch_op:
        batch_op.alter_column("is_read", type_=sa.DateTime(), existing_type=sa.Boolean(), nullable=True)
