# Days, airings and outbox
# Revision ID: 0004
# Revises: 0003
# Create Date: 2026-12-25 08:07:28.703792

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Apply this revision."""
    op.create_table(
        "outbox",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=False), nullable=False),
        sa.Column("exchange", sa.Text(), nullable=False),
        sa.Column("routing_key", sa.Text(), nullable=False),
        sa.Column("payload", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("attempts", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.CheckConstraint("attempts >= 0", name=op.f("ck_outbox_attempts")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_outbox")),
    )
    op.create_index(
        "ix_outbox_pending",
        "outbox",
        ["id"],
        unique=False,
        postgresql_where=sa.text("published_at IS NULL"),
    )
    op.create_table(
        "days",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("channel_id", sa.Integer(), nullable=False),
        sa.Column("on_date", sa.Date(), nullable=False),
        sa.Column("status", sa.String(length=10), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("seed", sa.BigInteger(), nullable=False),
        sa.Column("built_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_by", sa.Text(), nullable=False),
        sa.Column("sent_version", sa.Integer(), nullable=True),
        sa.Column("build_holes", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.CheckConstraint(
            "coalesce(sent_version, 0) <= version"
            " AND (status = 'ready') = (coalesce(sent_version, 0) = version)",
            name=op.f("ck_days_sent_version"),
        ),
        sa.CheckConstraint("status IN ('incomplete', 'ready')", name=op.f("ck_days_status")),
        sa.CheckConstraint("version >= 1", name=op.f("ck_days_version")),
        sa.ForeignKeyConstraint(
            ["channel_id"],
            ["channels.id"],
            name=op.f("fk_days_channel_id_channels"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_days")),
        sa.UniqueConstraint("channel_id", "on_date", name="uq_days_channel_id_on_date"),
    )
    op.create_index("ix_days_on_date", "days", ["on_date"], unique=False)
    op.create_table(
        "airings",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("day_id", sa.Uuid(), nullable=False),
        sa.Column("start_minute", sa.Integer(), nullable=False),
        sa.Column("end_minute", sa.Integer(), nullable=False),
        sa.Column("start_mode", sa.String(length=4), nullable=False),
        sa.Column("programme_id", sa.Uuid(), nullable=True),
        sa.Column("episode_id", sa.Uuid(), nullable=True),
        sa.Column("programme_title", sa.String(length=200), nullable=False),
        sa.Column("programme_slug", sa.String(length=64), nullable=False),
        sa.Column("color", sa.String(length=7), nullable=False),
        sa.Column("cover_id", sa.Uuid(), nullable=True),
        sa.Column("episode_number", sa.Integer(), nullable=False),
        sa.Column("episode_title", sa.String(length=200), nullable=True),
        sa.Column("episode_version", sa.Integer(), nullable=False),
        sa.Column("manual", sa.Boolean(), nullable=False),
        postgresql.ExcludeConstraint(
            (sa.column("day_id"), "="),
            (sa.text("int4range(start_minute, end_minute)"), "&&"),
            deferrable=True,
            initially="DEFERRED",
            using="gist",
            name="ex_airings_overlap",
        ),
        sa.CheckConstraint("start_mode IN ('soft', 'hard')", name=op.f("ck_airings_start_mode")),
        sa.CheckConstraint("end_minute > start_minute", name=op.f("ck_airings_order")),
        sa.CheckConstraint(
            "start_minute >= 0 AND end_minute <= 1440", name=op.f("ck_airings_bounds")
        ),
        sa.ForeignKeyConstraint(
            ["cover_id"],
            ["covers.id"],
            name=op.f("fk_airings_cover_id_covers"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["day_id"], ["days.id"], name=op.f("fk_airings_day_id_days"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["episode_id"],
            ["episodes.id"],
            name=op.f("fk_airings_episode_id_episodes"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["programme_id"],
            ["programmes.id"],
            name=op.f("fk_airings_programme_id_programmes"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_airings")),
    )
    op.create_index(op.f("ix_airings_cover_id"), "airings", ["cover_id"], unique=False)
    op.create_index(op.f("ix_airings_episode_id"), "airings", ["episode_id"], unique=False)
    op.create_index(op.f("ix_airings_programme_id"), "airings", ["programme_id"], unique=False)
    op.create_table(
        "airing_tracks",
        sa.Column("airing_id", sa.Uuid(), nullable=False),
        sa.Column("position", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("source", sa.String(length=8), nullable=False),
        sa.Column("source_key", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column(
            "artists", postgresql.ARRAY(sa.Text()), server_default=sa.text("'{}'"), nullable=False
        ),
        sa.Column("duration_ms", sa.Integer(), nullable=True),
        sa.Column("isrc", sa.Text(), nullable=True),
        sa.Column("release_title", sa.Text(), nullable=True),
        sa.Column("year", sa.Integer(), nullable=True),
        sa.Column("label", sa.Text(), nullable=True),
        sa.Column("cover_url", sa.Text(), nullable=True),
        sa.CheckConstraint(
            "source IN ('spotify', 'bandcamp')", name=op.f("ck_airing_tracks_source")
        ),
        sa.CheckConstraint("source_key <> ''", name=op.f("ck_airing_tracks_source_key")),
        sa.CheckConstraint("title <> ''", name=op.f("ck_airing_tracks_title")),
        sa.CheckConstraint("duration_ms > 0", name=op.f("ck_airing_tracks_duration")),
        sa.CheckConstraint("position >= 1", name=op.f("ck_airing_tracks_position")),
        sa.ForeignKeyConstraint(
            ["airing_id"],
            ["airings.id"],
            name=op.f("fk_airing_tracks_airing_id_airings"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("airing_id", "position", name=op.f("pk_airing_tracks")),
    )


def downgrade() -> None:
    """Revert this revision."""
    op.drop_table("airing_tracks")
    op.drop_index(op.f("ix_airings_programme_id"), table_name="airings")
    op.drop_index(op.f("ix_airings_episode_id"), table_name="airings")
    op.drop_index(op.f("ix_airings_cover_id"), table_name="airings")
    op.drop_table("airings")
    op.drop_index("ix_days_on_date", table_name="days")
    op.drop_table("days")
    op.drop_index(
        "ix_outbox_pending", table_name="outbox", postgresql_where=sa.text("published_at IS NULL")
    )
    op.drop_table("outbox")
