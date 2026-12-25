from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from typing import Protocol, final
from uuid import UUID

from app.services.catalogue import InvalidCursorError, Page, decode_cursor, encode_cursor
from app.services.unit_of_work import UnitOfWork


@final
@dataclass(frozen=True, slots=True)
class Play:
    """One track that went on air; `id` identifies the play."""

    id: UUID
    channel_id: int
    started_at: datetime

    # Both None for music outside the schedule.
    airing_id: UUID | None
    track_key: str | None

    title: str
    artist: str


@final
@dataclass(frozen=True, slots=True)
class AiringRef:
    """The titles of the airing a play belongs to."""

    programme_title: str
    programme_slug: str
    episode_number: int
    episode_title: str | None


@final
@dataclass(frozen=True, slots=True)
class AiredEntry:
    """A recorded play; `airing` is None when the airing is unknown."""

    play: Play
    received_at: datetime
    airing: AiringRef | None


@final
@dataclass(frozen=True, slots=True)
class AiredFilter:
    """Which plays to list; `since` and `until` are UTC dates, both included."""

    channel_id: int | None = None
    since: date | None = None
    until: date | None = None
    track_key: str | None = None

    @property
    def starts(self) -> datetime | None:
        """Return the first instant of the range."""
        return None if self.since is None else datetime.combine(self.since, time(), UTC)

    @property
    def ends(self) -> datetime | None:
        """Return the instant right after the range."""
        if self.until is None or self.until == date.max:
            return None
        return datetime.combine(self.until + timedelta(days=1), time(), UTC)


class AiredRepository(Protocol):
    """Store the append-only log of plays."""

    async def add(self, play: Play) -> bool:
        """Record a play unless its id is known; report whether it was new."""
        ...

    async def search(
        self,
        where: AiredFilter,
        after: tuple[datetime, UUID] | None,
        limit: int,
    ) -> Sequence[AiredEntry]:
        """Return plays, the newest first, after a position."""
        ...


class AiredUnit(UnitOfWork, Protocol):
    """A unit of work over the log of plays."""

    @property
    def aired(self) -> AiredRepository:
        """Return the log of this unit."""
        ...


async def record_play(unit: AiredUnit, play: Play) -> bool:
    """Record a play once; report whether it was new."""
    async with unit:
        added = await unit.aired.add(play)
        await unit.commit()
    return added


def _after(cursor: str | None) -> tuple[datetime, UUID] | None:
    if cursor is None:
        return None
    started, play_id = decode_cursor(cursor, (str, str))
    try:
        at = datetime.fromisoformat(str(started))
        identifier = UUID(str(play_id))
    except ValueError as error:
        raise InvalidCursorError from error
    if at.tzinfo is None:
        raise InvalidCursorError
    return at, identifier


async def list_plays(
    unit: AiredUnit,
    where: AiredFilter,
    cursor: str | None,
    limit: int,
) -> Page[AiredEntry]:
    """Return one page of plays, the newest first."""
    after = _after(cursor)
    async with unit:
        found = await unit.aired.search(where, after, limit + 1)
    entries = tuple(found[:limit])
    if len(found) <= limit:
        return Page(entries, None)
    last = entries[-1].play
    return Page(entries, encode_cursor((last.started_at.isoformat(), str(last.id))))
