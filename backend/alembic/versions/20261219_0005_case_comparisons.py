"""Persist owner-scoped, source-grounded judgment comparisons."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "20261219_0005"
down_revision = "20261219_0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "case_comparisons",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "owner_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "case_a_document_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("documents.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "case_b_document_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("documents.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("model_name", sa.String(128), nullable=False),
        sa.Column("result_json", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.CheckConstraint(
            "case_a_document_id <> case_b_document_id",
            name="ck_case_comparison_distinct_documents",
        ),
    )
    op.create_index("ix_case_comparisons_owner_id", "case_comparisons", ["owner_id"])


def downgrade() -> None:
    op.drop_table("case_comparisons")
