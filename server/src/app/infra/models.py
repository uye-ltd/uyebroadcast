from datetime import date, datetime
from typing import Any, Final
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Computed,
    Date,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Identity,
    Index,
    LargeBinary,
    MetaData,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, ExcludeConstraint
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

NAMING_CONVENTION: Final[dict[str, str]] = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}
SLUG_CHECK: Final[str] = "slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'"


class Base(DeclarativeBase):
    """Declarative base whose metadata Alembic migrates."""

    metadata = MetaData(naming_convention=NAMING_CONVENTION)


class CoverRow(Base):
    """A re-encoded cover with its thumbnail."""

    __tablename__ = "covers"

    id: Mapped[UUID] = mapped_column(primary_key=True)
    width: Mapped[int]
    height: Mapped[int]
    image: Mapped[bytes] = mapped_column(LargeBinary, deferred=True)
    thumbnail: Mapped[bytes] = mapped_column(LargeBinary, deferred=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ProgrammeRow(Base):
    """A programme."""

    __tablename__ = "programmes"
    __table_args__ = (
        CheckConstraint("title <> ''", name="title"),
        CheckConstraint(SLUG_CHECK, name="slug"),
        CheckConstraint("color ~ '^#[0-9a-f]{6}$'", name="color"),
        CheckConstraint("duration_minutes BETWEEN 1 AND 1440", name="duration"),
        CheckConstraint("start_mode IN ('soft', 'hard')", name="start_mode"),
        CheckConstraint("version >= 1", name="version"),
        # The target of the options' foreign key, which fixes the duration while in use.
        UniqueConstraint("id", "duration_minutes", name="uq_programmes_id_duration"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    slug: Mapped[str] = mapped_column(String(64), unique=True)
    description: Mapped[str] = mapped_column(Text)
    color: Mapped[str] = mapped_column(String(7))
    cover_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("covers.id", ondelete="RESTRICT"),
        index=True,
    )
    duration_minutes: Mapped[int]
    start_mode: Mapped[str] = mapped_column(String(4))
    version: Mapped[int]
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class EpisodeRow(Base):
    """An episode of a programme."""

    __tablename__ = "episodes"
    __table_args__ = (
        UniqueConstraint("programme_id", "number", name="uq_episodes_programme_id"),
        CheckConstraint("number >= 1", name="number"),
        CheckConstraint("title <> ''", name="title"),
        CheckConstraint("status IN ('draft', 'ready')", name="status"),
        CheckConstraint("version >= 1", name="version"),
        Index("ix_episodes_created_at_id", "created_at", "id"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    programme_id: Mapped[UUID] = mapped_column(ForeignKey("programmes.id", ondelete="RESTRICT"))
    number: Mapped[int]
    title: Mapped[str | None] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text)
    cover_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("covers.id", ondelete="RESTRICT"),
        index=True,
    )
    status: Mapped[str] = mapped_column(String(5))
    version: Mapped[int]
    updated_by: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )


class TrackCopy:
    """The columns of a position of a tracklist with the copy of its catalogue track."""

    position: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    source: Mapped[str] = mapped_column(String(8))
    source_key: Mapped[str] = mapped_column(Text)
    title: Mapped[str] = mapped_column(Text)
    artists: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default=text("'{}'"))
    duration_ms: Mapped[int | None]
    isrc: Mapped[str | None] = mapped_column(Text)
    release_title: Mapped[str | None] = mapped_column(Text)
    year: Mapped[int | None]
    label: Mapped[str | None] = mapped_column(Text)
    cover_url: Mapped[str | None] = mapped_column(Text)


def track_checks() -> tuple[CheckConstraint, ...]:
    """Return the constraints of `TrackCopy` for one table."""
    return (
        CheckConstraint("position >= 1", name="position"),
        CheckConstraint("source IN ('spotify', 'bandcamp')", name="source"),
        CheckConstraint("source_key <> ''", name="source_key"),
        CheckConstraint("title <> ''", name="title"),
        CheckConstraint("duration_ms > 0", name="duration"),
    )


class EpisodeTrackRow(TrackCopy, Base):
    """A track of an episode."""

    __tablename__ = "episode_tracks"
    __table_args__ = (
        *track_checks(),
        Index("ix_episode_tracks_source_key", "source", "source_key"),
    )

    episode_id: Mapped[UUID] = mapped_column(
        ForeignKey("episodes.id", ondelete="CASCADE"),
        primary_key=True,
    )


class ChannelRow(Base):
    """A station of the radio."""

    __tablename__ = "channels"
    __table_args__ = (
        CheckConstraint("title <> ''", name="title"),
        CheckConstraint(SLUG_CHECK, name="slug"),
        CheckConstraint("color IN ('blue', 'red')", name="color"),
        CheckConstraint("crossfade_seconds BETWEEN 0 AND 30", name="crossfade"),
        CheckConstraint("array_position(tags, '') IS NULL", name="tags"),
        CheckConstraint("version >= 1", name="version"),
    )

    # Rows are never deleted, so the sequence never gives an ID twice.
    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    slug: Mapped[str] = mapped_column(String(64), unique=True)
    color: Mapped[str] = mapped_column(String(4))
    crossfade_seconds: Mapped[int]
    tags: Mapped[list[str]] = mapped_column(ARRAY(Text))
    sort_order: Mapped[int]
    version: Mapped[int]
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class RuleDayRow(Base):
    """The rules of one weekday template or special date of a channel."""

    __tablename__ = "rule_days"
    __table_args__ = (
        CheckConstraint("num_nonnulls(weekday, on_date) = 1", name="kind"),
        CheckConstraint("weekday BETWEEN 0 AND 6", name="weekday"),
        CheckConstraint("version >= 1", name="version"),
        UniqueConstraint("channel_id", "weekday", name="uq_rule_days_channel_id_weekday"),
        UniqueConstraint("channel_id", "on_date", name="uq_rule_days_channel_id_on_date"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    channel_id: Mapped[int] = mapped_column(ForeignKey("channels.id", ondelete="RESTRICT"))
    weekday: Mapped[int | None]
    on_date: Mapped[date | None] = mapped_column(Date)
    version: Mapped[int]


class WindowRow(Base):
    """A window of a day; weights of its options add up to 100 (a trigger checks it)."""

    __tablename__ = "windows"
    __table_args__ = (
        CheckConstraint("start_minute >= 0 AND end_minute <= 1440", name="bounds"),
        CheckConstraint("end_minute > start_minute", name="order"),
        UniqueConstraint("id", "length_minutes", name="uq_windows_id_length"),
        ExcludeConstraint(
            ("day_id", "="),
            (text("int4range(start_minute, end_minute)"), "&&"),
            using="gist",
            name="ex_windows_overlap",
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    day_id: Mapped[UUID] = mapped_column(ForeignKey("rule_days.id", ondelete="CASCADE"))
    start_minute: Mapped[int]
    end_minute: Mapped[int]
    length_minutes: Mapped[int] = mapped_column(
        Computed("end_minute - start_minute", persisted=True)
    )


class WindowOptionRow(Base):
    """A programme of a window."""

    __tablename__ = "window_options"
    __table_args__ = (
        ForeignKeyConstraint(
            ["window_id", "duration_minutes"],
            ["windows.id", "windows.length_minutes"],
            name="fk_window_options_window",
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["programme_id", "duration_minutes"],
            ["programmes.id", "programmes.duration_minutes"],
            name="fk_window_options_programme",
            ondelete="RESTRICT",
        ),
        CheckConstraint("weight BETWEEN 1 AND 100", name="weight"),
        CheckConstraint("pick IN ('random', 'in_order', 'newest')", name="pick"),
        CheckConstraint("rest_days BETWEEN 0 AND 3650", name="rest_days"),
        Index("ix_window_options_programme_id", "programme_id"),
    )

    window_id: Mapped[UUID] = mapped_column(primary_key=True)
    programme_id: Mapped[UUID] = mapped_column(primary_key=True)

    # The length of both the window and the programme.
    duration_minutes: Mapped[int]

    weight: Mapped[int]
    pick: Mapped[str] = mapped_column(String(8))
    rest_days: Mapped[int]


class DayRow(Base):
    """The schedule of a channel for one UTC date."""

    __tablename__ = "days"
    __table_args__ = (
        UniqueConstraint("channel_id", "on_date", name="uq_days_channel_id_on_date"),
        CheckConstraint("status IN ('incomplete', 'ready')", name="status"),
        CheckConstraint("version >= 1", name="version"),
        # A ready day is always sent, in the transaction that makes it ready.
        CheckConstraint(
            "coalesce(sent_version, 0) <= version"
            " AND (status = 'ready') = (coalesce(sent_version, 0) = version)",
            name="sent_version",
        ),
        Index("ix_days_on_date", "on_date"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    channel_id: Mapped[int] = mapped_column(ForeignKey("channels.id", ondelete="RESTRICT"))
    on_date: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(10))
    version: Mapped[int]
    seed: Mapped[int] = mapped_column(BigInteger)
    built_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_by: Mapped[str] = mapped_column(Text)
    sent_version: Mapped[int | None]

    # What the builder could not fill, with the reasons.
    build_holes: Mapped[list[dict[str, Any]]] = mapped_column(JSONB)


class AiringRow(Base):
    """A copy of an episode at a time of a day; it outlives the episode and the programme."""

    __tablename__ = "airings"
    __table_args__ = (
        CheckConstraint("start_minute >= 0 AND end_minute <= 1440", name="bounds"),
        CheckConstraint("end_minute > start_minute", name="order"),
        CheckConstraint("start_mode IN ('soft', 'hard')", name="start_mode"),
        # Deferred: a swap moves one airing after the other.
        ExcludeConstraint(
            ("day_id", "="),
            (text("int4range(start_minute, end_minute)"), "&&"),
            using="gist",
            name="ex_airings_overlap",
            deferrable=True,
            initially="DEFERRED",
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    day_id: Mapped[UUID] = mapped_column(ForeignKey("days.id", ondelete="CASCADE"))
    start_minute: Mapped[int]
    end_minute: Mapped[int]
    start_mode: Mapped[str] = mapped_column(String(4))
    programme_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("programmes.id", ondelete="SET NULL"),
        index=True,
    )
    episode_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("episodes.id", ondelete="SET NULL"),
        index=True,
    )
    programme_title: Mapped[str] = mapped_column(String(200))
    programme_slug: Mapped[str] = mapped_column(String(64))
    color: Mapped[str] = mapped_column(String(7))
    cover_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("covers.id", ondelete="RESTRICT"),
        index=True,
    )
    episode_number: Mapped[int]
    episode_title: Mapped[str | None] = mapped_column(String(200))
    episode_version: Mapped[int]
    manual: Mapped[bool]


class AiringTrackRow(TrackCopy, Base):
    """A track of an airing."""

    __tablename__ = "airing_tracks"
    __table_args__ = track_checks()

    airing_id: Mapped[UUID] = mapped_column(
        ForeignKey("airings.id", ondelete="CASCADE"),
        primary_key=True,
    )


class OutboxRow(Base):
    """A message to publish; written in the transaction of the change it reports."""

    __tablename__ = "outbox"
    __table_args__ = (
        CheckConstraint("attempts >= 0", name="attempts"),
        Index("ix_outbox_pending", "id", postgresql_where=text("published_at IS NULL")),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    exchange: Mapped[str] = mapped_column(Text)
    routing_key: Mapped[str] = mapped_column(Text)
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    attempts: Mapped[int] = mapped_column(server_default=text("0"))
    last_error: Mapped[str | None] = mapped_column(Text)

    # Set on a message that can never be published.
    set_aside_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AiredTrackRow(Base):
    """A track that went on air. Append-only, without foreign keys that could refuse history."""

    __tablename__ = "aired_tracks"
    __table_args__ = (
        Index("ix_aired_tracks_started_at", "started_at", "id"),
        Index("ix_aired_tracks_channel_id_started_at", "channel_id", "started_at", "id"),
        Index(
            "ix_aired_tracks_track_key_started_at",
            "track_key",
            "started_at",
            postgresql_where=text("track_key IS NOT NULL"),
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    channel_id: Mapped[int]
    airing_id: Mapped[UUID | None]
    track_key: Mapped[str | None] = mapped_column(String(255))
    title: Mapped[str] = mapped_column(Text)
    artist: Mapped[str] = mapped_column(Text)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
