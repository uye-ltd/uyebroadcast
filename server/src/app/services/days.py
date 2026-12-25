from collections.abc import Collection, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from itertools import pairwise
from typing import Any, ClassVar, Final, Literal, Protocol, final, override
from uuid import UUID, uuid4

from app.services.channels import Channel, ChannelRepository
from app.services.episodes import EpisodeRepository, EpisodeTrack, ReadyEpisode, Tracklist
from app.services.errors import ConflictError, InvalidInputError, NotFoundError
from app.services.outbox import SCHEMA_VERSION, Message, OutboxRepository
from app.services.programmes import Programme, ProgrammeRepository, StartMode
from app.services.rules import RuleRepository
from app.services.timing import slot_ms
from app.services.unit_of_work import UnitOfWork
from app.services.windows import DAY_MINUTES

type DayStatus = Literal["incomplete", "ready"]

# `uncovered`: no window. `no_episode`: a window that no episode may fill. `missed`: a window that
# had begun when the day was built. `removed`: an edit left the time empty.
type HoleReason = Literal["uncovered", "no_episode", "missed", "removed"]

# Liquidsoap prepares the next track ahead of time.
LOCK_BEFORE_START: Final[timedelta] = timedelta(seconds=60)


@final
class DayNotFoundError(NotFoundError):
    """The day has not been built."""

    code: ClassVar[str | None] = "day_not_found"

    def __init__(self) -> None:
        super().__init__("The channel has no day for this date")


@final
class AiringNotFoundError(NotFoundError):
    """The day has no such airing."""

    code: ClassVar[str | None] = "airing_not_found"

    def __init__(self) -> None:
        super().__init__("The day has no such airing")


@final
class DayReadOnlyError(ConflictError):
    """The day is over."""

    code: ClassVar[str | None] = "day_read_only"

    def __init__(self) -> None:
        super().__init__("A day that is over cannot be changed")


@final
class AiringLockedError(ConflictError):
    """The time of the airing is about to come or has passed."""

    code: ClassVar[str | None] = "airing_locked"

    def __init__(self) -> None:
        super().__init__("What starts within a minute or has started cannot be changed")


@final
class AiringBoundsError(InvalidInputError):
    """An airing does not fit into the day."""

    code: ClassVar[str | None] = "airing_bounds"

    def __init__(self) -> None:
        super().__init__("An airing ends after it starts and does not cross midnight")


@final
@dataclass(frozen=True, slots=True)
class Airing(Tracklist):
    """A copy of an episode at a time of a day, in minutes from midnight UTC."""

    id: UUID
    start_minute: int
    end_minute: int
    start_mode: StartMode

    # None once the programme or the episode is deleted; the copies below remain.
    programme_id: UUID | None
    episode_id: UUID | None

    programme_title: str
    programme_slug: str
    color: str

    # The cover of the episode, or of its programme.
    cover_id: UUID | None

    episode_number: int
    episode_title: str | None

    # The version of the episode when it was copied.
    episode_version: int

    # Whether an editor placed or changed the airing.
    manual: bool

    tracks: tuple[EpisodeTrack, ...]

    @property
    @override
    def slot_ms(self) -> int:
        """Return the length of the airing."""
        return slot_ms(self.end_minute - self.start_minute)


@final
class AiringsOverlapError(ConflictError):
    """Other airings take the time."""

    code: ClassVar[str | None] = "airings_overlap"

    def __init__(self, airings: Sequence[Airing]) -> None:
        super().__init__("Other airings take this time")
        self.airings = tuple(airings)

    @property
    @override
    def errors(self) -> list[dict[str, Any]]:
        """List the airings in the way."""
        return [
            {
                "airing_id": str(airing.id),
                "start_minute": airing.start_minute,
                "end_minute": airing.end_minute,
            }
            for airing in self.airings
        ]


@final
@dataclass(frozen=True, slots=True)
class Hole:
    """A part of a day without an airing."""

    start_minute: int
    end_minute: int
    reason: HoleReason

    def blocks(self, editable_from: int) -> bool:
        """Report whether the hole keeps the day off the air; time that has passed does not."""
        return self.reason != "missed" and self.end_minute > editable_from


@final
@dataclass(frozen=True, slots=True)
class Day:
    """The airings of a channel on one UTC date."""

    id: UUID
    channel_id: int
    on: date
    status: DayStatus
    version: int
    seed: int
    built_at: datetime
    updated_at: datetime
    updated_by: str

    # The last version given to uyeradio.
    sent_version: int | None

    # What the builder could not fill.
    build_holes: tuple[Hole, ...]

    airings: tuple[Airing, ...]

    @property
    def holes(self) -> tuple[Hole, ...]:
        """Return the minutes without an airing, split by reason."""
        return find_holes(
            [(airing.start_minute, airing.end_minute) for airing in self.airings],
            self.build_holes,
            "removed",
        )

    def is_ready(self, editable_from: int) -> bool:
        """Report whether the day may go on air; what can no longer change does not matter."""
        return (
            any(airing.can_be_ready for airing in self.airings)
            and not any(hole.blocks(editable_from) for hole in self.holes)
            and all(
                airing.can_be_ready or airing.start_minute < editable_from
                for airing in self.airings
            )
        )


@final
@dataclass(frozen=True, slots=True)
class Scheduled:
    """When an episode airs, for the rules on repeats and order."""

    programme_id: UUID | None
    episode_id: UUID | None
    number: int
    on: date
    start_minute: int


@final
@dataclass(frozen=True, slots=True)
class DaySummary:
    """The state of a day in the calendar."""

    channel_id: int
    on: date
    status: DayStatus
    version: int
    sent_version: int | None


def find_holes(
    taken: Sequence[tuple[int, int]],
    reasons: Sequence[Hole],
    default: HoleReason,
) -> tuple[Hole, ...]:
    """Return the free minutes of a day; each part has the reason that covers it, or the default."""
    points = {0, DAY_MINUTES, *(point for span in taken for point in span)}
    points |= {point for hole in reasons for point in (hole.start_minute, hole.end_minute)}
    edges = sorted(points)
    found: list[Hole] = []
    previous: Hole | None = None
    for start, end in pairwise(edges):
        if any(first <= start < last for first, last in taken):
            continue
        cause = next((h for h in reasons if h.start_minute <= start < h.end_minute), None)

        # Neighbouring windows stay apart; the parts of one window or of uncovered time join.
        joined = bool(found) and found[-1].end_minute == start and previous is cause
        opened = found.pop().start_minute if joined else start
        found.append(Hole(opened, end, default if cause is None else cause.reason))
        previous = cause
    return tuple(found)


def editable_from(on: date, now: datetime) -> int:
    """Return the first minute of a date at which an airing may still be changed."""
    ahead = now + LOCK_BEFORE_START - datetime.combine(on, time(), UTC)
    if ahead < timedelta():
        return 0
    return min(ahead // timedelta(minutes=1) + 1, DAY_MINUTES)


def airing_of(
    programme: Programme,
    source: ReadyEpisode,
    span: tuple[int, int],
    *,
    manual: bool,
) -> Airing:
    """Copy an episode into a new airing."""
    episode = source.episode
    return Airing(
        id=uuid4(),
        start_minute=span[0],
        end_minute=span[1],
        start_mode=programme.start_mode,
        programme_id=programme.id,
        episode_id=episode.id,
        programme_title=programme.title,
        programme_slug=programme.slug,
        color=programme.color,
        cover_id=episode.cover_id or programme.cover_id,
        episode_number=episode.number,
        episode_title=episode.title,
        episode_version=episode.version,
        manual=manual,
        tracks=source.tracks,
    )


def _instant(on: date, minute: int) -> str:
    at = datetime.combine(on, time()) + timedelta(minutes=minute)
    return f"{at.isoformat()}Z"


def day_message(channel: Channel, day: Day) -> Message:
    """Build the snapshot of a day; an airing that cannot play is left out."""
    return Message(
        routing_key=f"day.{channel.id}",
        payload={
            "schema": SCHEMA_VERSION,
            "channel_id": channel.id,
            "slug": channel.slug,
            "date": day.on.isoformat(),
            "version": day.version,
            "airings": [
                {
                    "id": str(airing.id),
                    "starts_at": _instant(day.on, airing.start_minute),
                    "ends_at": _instant(day.on, airing.end_minute),
                    "start_mode": airing.start_mode,
                    "programme": {
                        "title": airing.programme_title,
                        "slug": airing.programme_slug,
                    },
                    "episode": {"number": airing.episode_number, "title": airing.episode_title},
                    "tracks": [
                        {
                            "key": track.key,
                            "title": track.title,
                            "artists": list(track.artists),
                            "duration_ms": track.duration_ms,
                        }
                        for track in airing.tracks
                    ],
                }
                for airing in day.airings
                if airing.can_be_ready
            ],
        },
    )


class DayRepository(Protocol):
    """Store days within a unit of work."""

    async def get(self, channel_id: int, on: date, *, lock: bool = False) -> Day | None:
        """Find a day with its airings, optionally locking its row."""
        ...

    async def on_date(self, on: date) -> Sequence[Day]:
        """Return the days of every channel for a date."""
        ...

    async def since(self, channel_id: int, on: date) -> Sequence[Day]:
        """Return the days of a channel from a date on."""
        ...

    async def save(self, day: Day, before: Day | None) -> None:
        """Write a new day, or what changed since `before`."""
        ...

    async def summaries(self, since: date, until: date) -> Sequence[DaySummary]:
        """Return the state of every day between two dates, both included."""
        ...

    async def scheduled(
        self,
        channel_id: int,
        programme_ids: Collection[UUID],
        excluding: date,
    ) -> Sequence[Scheduled]:
        """Return the airings of the programmes on the channel's other dates."""
        ...


class DayUnit(UnitOfWork, Protocol):
    """A unit of work over days."""

    @property
    def channels(self) -> ChannelRepository:
        """Return the channels of this unit."""
        ...

    @property
    def rules(self) -> RuleRepository:
        """Return the rules of this unit."""
        ...

    @property
    def programmes(self) -> ProgrammeRepository:
        """Return the programmes of this unit."""
        ...

    @property
    def episodes(self) -> EpisodeRepository:
        """Return the episodes of this unit."""
        ...

    @property
    def days(self) -> DayRepository:
        """Return the days of this unit."""
        ...

    @property
    def outbox(self) -> OutboxRepository:
        """Return the outbox of this unit."""
        ...


async def require_day(unit: DayUnit, channel_id: int, on: date, *, lock: bool = False) -> Day:
    """Return a day that must exist."""
    day = await unit.days.get(channel_id, on, lock=lock)
    if day is None:
        raise DayNotFoundError
    return day


def find_airing(day: Day, airing_id: UUID) -> Airing:
    """Return an airing that the day must have."""
    airing = next((airing for airing in day.airings if airing.id == airing_id), None)
    if airing is None:
        raise AiringNotFoundError
    return airing
