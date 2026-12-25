from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import ClassVar, Final, Literal, final
from uuid import UUID

from app.services.channels import Channel, require_channel
from app.services.days import (
    Airing,
    Day,
    DaySummary,
    DayUnit,
    Hole,
    editable_from,
    find_airing,
    require_day,
)
from app.services.errors import InvalidInputError
from app.services.timing import Clock, Fit, effective_ms, fit_of

# All but `short_with_crossfade` keep the day off the air.
type DayWarningCode = Literal["no_tracks", "unknown_durations", "too_short", "short_with_crossfade"]

MAX_RANGE_DAYS: Final[int] = 400


@final
class DateRangeError(InvalidInputError):
    """The calendar covers a limited number of days."""

    code: ClassVar[str | None] = "date_range"

    def __init__(self) -> None:
        super().__init__(f"Ask for at most {MAX_RANGE_DAYS} days, from the earlier to the later")


@final
@dataclass(frozen=True, slots=True)
class DayWarning:
    """What is wrong with the tracks of an airing."""

    code: DayWarningCode
    airing_id: UUID
    start_minute: int

    # Whether it keeps the day off the air.
    blocking: bool


@final
@dataclass(frozen=True, slots=True)
class DayState:
    """A day as an editor sees it at a moment."""

    day: Day

    # Airings that start before this minute are locked.
    editable_from: int

    # The current versions of the episodes that still exist.
    episode_versions: Mapping[UUID, int]

    # How long the tracks of the channel overlap on air.
    crossfade_seconds: int

    def effective_ms(self, airing: Airing) -> int:
        """Return how long the tracks of an airing last on this channel."""
        return effective_ms(airing.total_ms, len(airing.tracks), self.crossfade_seconds)

    def fit(self, airing: Airing) -> Fit:
        """Compare the length on air with the slot."""
        return fit_of(self.effective_ms(airing), airing.slot_ms)

    def locked(self, airing: Airing) -> bool:
        """Report whether an airing can no longer change."""
        return airing.start_minute < self.editable_from

    def outdated(self, airing: Airing) -> bool:
        """Report whether the episode changed after it was copied."""
        if airing.episode_id is None:
            return False
        current = self.episode_versions.get(airing.episode_id, airing.episode_version)
        return current != airing.episode_version

    def blocks(self, hole: Hole) -> bool:
        """Report whether a hole keeps the day off the air."""
        return hole.blocks(self.editable_from)

    @property
    def warnings(self) -> tuple[DayWarning, ...]:
        """Return what is wrong with the tracks of airings."""
        found: list[DayWarning] = []
        for airing in self.day.airings:
            code: DayWarningCode
            if not airing.tracks:
                code = "no_tracks"
            elif airing.without_duration:
                code = "unknown_durations"
            elif airing.fit == "too_short":
                code = "too_short"
            elif self.fit(airing) == "too_short":
                code = "short_with_crossfade"
            else:
                continue
            blocking = code != "short_with_crossfade" and not self.locked(airing)
            found.append(DayWarning(code, airing.id, airing.start_minute, blocking))
        return tuple(found)


@final
@dataclass(frozen=True, slots=True)
class ChannelDay:
    """A channel and its day, if it was built."""

    channel: Channel
    view: DayState | None


@final
@dataclass(frozen=True, slots=True)
class DateView:
    """The days of all channels for one date."""

    on: date
    now: datetime
    channels: tuple[ChannelDay, ...]


async def view_days(
    unit: DayUnit,
    days: Sequence[tuple[Channel, Day]],
    now: datetime,
) -> list[DayState]:
    """Add to days what depends on the time, the channel and the current episodes."""
    ids = {airing.episode_id for _, day in days for airing in day.airings if airing.episode_id}
    versions = await unit.episodes.versions(ids)
    return [
        DayState(day, editable_from(day.on, now), versions, channel.crossfade_seconds)
        for channel, day in days
    ]


async def get_date(unit: DayUnit, on: date, clock: Clock) -> DateView:
    """Return the day of every active channel, and of archived channels that have one."""
    now = clock()
    async with unit:
        channels = await unit.channels.list(archived=None)
        by_id = {channel.id: channel for channel in channels}
        days = [(by_id[day.channel_id], day) for day in await unit.days.on_date(on)]
        views = await view_days(unit, days, now)
    by_channel = {view.day.channel_id: view for view in views}
    return DateView(
        on,
        now,
        tuple(
            ChannelDay(channel, by_channel.get(channel.id))
            for channel in channels
            if channel.archived_at is None or channel.id in by_channel
        ),
    )


async def get_day(unit: DayUnit, channel_id: int, on: date, clock: Clock) -> DayState:
    """Return one day."""
    async with unit:
        channel = await require_channel(unit.channels, channel_id)
        day = await require_day(unit, channel_id, on)
        return (await view_days(unit, [(channel, day)], clock()))[0]


async def get_airing(
    unit: DayUnit,
    channel_id: int,
    on: date,
    airing_id: UUID,
    clock: Clock,
) -> tuple[DayState, Airing]:
    """Return an airing of a day."""
    view = await get_day(unit, channel_id, on, clock)
    return view, find_airing(view.day, airing_id)


async def calendar(unit: DayUnit, since: date, until: date) -> Sequence[DaySummary]:
    """Return the state of the days between two dates, both included."""
    if not timedelta() <= until - since < timedelta(days=MAX_RANGE_DAYS):
        raise DateRangeError
    async with unit:
        return await unit.days.summaries(since, until)


async def tomorrow_ready(unit: DayUnit, clock: Clock) -> dict[str, bool]:
    """Tell for each active channel, by slug, whether tomorrow is ready."""
    tomorrow = clock().date() + timedelta(days=1)
    async with unit:
        channels = await unit.channels.list(archived=False)
        summaries = await unit.days.summaries(tomorrow, tomorrow)
    ready = {summary.channel_id for summary in summaries if summary.status == "ready"}
    return {channel.slug: channel.id in ready for channel in channels}
