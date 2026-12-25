# Channels and rules
# Revision ID: 0003
# Revises: 0002
# Create Date: 2026-12-25 07:38:57.163457

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# The channels of uyeradio; their IDs are part of the message contracts.
SEED = """
    INSERT INTO channels
        (id, title, slug, color, crossfade_seconds, tags, sort_order, version)
    VALUES
        (1, 'Traumprinz', 'traumprinz', 'blue', 10, ARRAY[
            'traumprinz',
            'lost house',
            'planet uterus',
            'dj metatron',
            'dj healer',
            'endless chill',
            'working environment',
            'prime minister of doom',
            'essential giegling',
            'home/club listening'
        ], 1, 1),
        (2, 'Yurets', 'yurets', 'red', 0, ARRAY[
            'yurets collection',
            'random selection',
            'best of',
            'literally anything',
            'musical encyclopedia',
            'nobrow mashup',
            'deep (re)search',
            'egalitarism',
            'librarian punk',
            'experiments on freedom',
            'jingles and jungles',
            'answer from above',
            'time waste',
            'cryptoacoustic',
            'sonic artefacts',
            'great archive of human civilization',
            'slice of eternity',
            'blood and milk'
        ], 2, 1)
"""

# A deferred check of a rule that no column constraint can state.
WEIGHTS_FUNCTION = """
    CREATE FUNCTION check_window_weights() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
        checked uuid;
    BEGIN
        IF TG_TABLE_NAME = 'windows' THEN
            checked := NEW.id;
        ELSIF TG_OP = 'DELETE' THEN
            checked := OLD.window_id;
        ELSE
            checked := NEW.window_id;
        END IF;
        IF EXISTS (SELECT FROM windows WHERE id = checked)
            AND (SELECT coalesce(sum(weight), 0) FROM window_options WHERE window_id = checked)
                <> 100
        THEN
            RAISE EXCEPTION 'the weights of window % do not add up to 100', checked
                USING ERRCODE = 'check_violation';
        END IF;
        RETURN NULL;
    END
    $$
"""


def upgrade() -> None:
    """Apply this revision."""
    # Trusted since Postgres 13: the owner of the database may create it.
    op.execute("CREATE EXTENSION IF NOT EXISTS btree_gist")
    op.create_unique_constraint(
        "uq_programmes_id_duration", "programmes", ["id", "duration_minutes"]
    )
    op.create_table(
        "channels",
        sa.Column("id", sa.Integer(), sa.Identity(always=False), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("slug", sa.String(length=64), nullable=False),
        sa.Column("color", sa.String(length=4), nullable=False),
        sa.Column("crossfade_seconds", sa.Integer(), nullable=False),
        sa.Column("tags", postgresql.ARRAY(sa.Text()), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("array_position(tags, '') IS NULL", name=op.f("ck_channels_tags")),
        sa.CheckConstraint("color IN ('blue', 'red')", name=op.f("ck_channels_color")),
        sa.CheckConstraint("slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'", name=op.f("ck_channels_slug")),
        sa.CheckConstraint("title <> ''", name=op.f("ck_channels_title")),
        sa.CheckConstraint(
            "crossfade_seconds BETWEEN 0 AND 30", name=op.f("ck_channels_crossfade")
        ),
        sa.CheckConstraint("version >= 1", name=op.f("ck_channels_version")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_channels")),
        sa.UniqueConstraint("slug", name=op.f("uq_channels_slug")),
    )
    op.create_table(
        "rule_days",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("channel_id", sa.Integer(), nullable=False),
        sa.Column("weekday", sa.Integer(), nullable=True),
        sa.Column("on_date", sa.Date(), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.CheckConstraint("num_nonnulls(weekday, on_date) = 1", name=op.f("ck_rule_days_kind")),
        sa.CheckConstraint("version >= 1", name=op.f("ck_rule_days_version")),
        sa.CheckConstraint("weekday BETWEEN 0 AND 6", name=op.f("ck_rule_days_weekday")),
        sa.ForeignKeyConstraint(
            ["channel_id"],
            ["channels.id"],
            name=op.f("fk_rule_days_channel_id_channels"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_rule_days")),
        sa.UniqueConstraint("channel_id", "on_date", name="uq_rule_days_channel_id_on_date"),
        sa.UniqueConstraint("channel_id", "weekday", name="uq_rule_days_channel_id_weekday"),
    )
    op.create_table(
        "windows",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("day_id", sa.Uuid(), nullable=False),
        sa.Column("start_minute", sa.Integer(), nullable=False),
        sa.Column("end_minute", sa.Integer(), nullable=False),
        sa.Column(
            "length_minutes",
            sa.Integer(),
            sa.Computed("end_minute - start_minute", persisted=True),
            nullable=False,
        ),
        postgresql.ExcludeConstraint(
            (sa.column("day_id"), "="),
            (sa.text("int4range(start_minute, end_minute)"), "&&"),
            using="gist",
            name="ex_windows_overlap",
        ),
        sa.CheckConstraint("end_minute > start_minute", name=op.f("ck_windows_order")),
        sa.CheckConstraint(
            "start_minute >= 0 AND end_minute <= 1440", name=op.f("ck_windows_bounds")
        ),
        sa.ForeignKeyConstraint(
            ["day_id"],
            ["rule_days.id"],
            name=op.f("fk_windows_day_id_rule_days"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_windows")),
        sa.UniqueConstraint("id", "length_minutes", name="uq_windows_id_length"),
    )
    op.create_table(
        "window_options",
        sa.Column("window_id", sa.Uuid(), nullable=False),
        sa.Column("programme_id", sa.Uuid(), nullable=False),
        sa.Column("duration_minutes", sa.Integer(), nullable=False),
        sa.Column("weight", sa.Integer(), nullable=False),
        sa.Column("pick", sa.String(length=8), nullable=False),
        sa.Column("rest_days", sa.Integer(), nullable=False),
        sa.CheckConstraint(
            "pick IN ('random', 'in_order', 'newest')", name=op.f("ck_window_options_pick")
        ),
        sa.CheckConstraint(
            "rest_days BETWEEN 0 AND 3650", name=op.f("ck_window_options_rest_days")
        ),
        sa.CheckConstraint("weight BETWEEN 1 AND 100", name=op.f("ck_window_options_weight")),
        sa.ForeignKeyConstraint(
            ["programme_id", "duration_minutes"],
            ["programmes.id", "programmes.duration_minutes"],
            name="fk_window_options_programme",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["window_id", "duration_minutes"],
            ["windows.id", "windows.length_minutes"],
            name="fk_window_options_window",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("window_id", "programme_id", name=op.f("pk_window_options")),
    )
    op.create_index(
        "ix_window_options_programme_id", "window_options", ["programme_id"], unique=False
    )
    op.execute(WEIGHTS_FUNCTION)
    for table, events in (("windows", "INSERT"), ("window_options", "INSERT OR UPDATE OR DELETE")):
        op.execute(
            f"CREATE CONSTRAINT TRIGGER {table}_weights AFTER {events} ON {table}"
            " DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_window_weights()"
        )
    op.execute(SEED)
    op.execute("SELECT setval(pg_get_serial_sequence('channels', 'id'), 2)")


def downgrade() -> None:
    """Revert this revision."""
    op.drop_index("ix_window_options_programme_id", table_name="window_options")
    op.drop_table("window_options")
    op.drop_table("windows")
    op.drop_table("rule_days")
    op.drop_table("channels")
    op.drop_constraint("uq_programmes_id_duration", "programmes", type_="unique")
    op.execute("DROP FUNCTION check_window_weights()")
    op.execute("DROP EXTENSION btree_gist")
