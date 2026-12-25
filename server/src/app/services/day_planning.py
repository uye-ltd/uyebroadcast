import secrets
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass, replace
from datetime import date, datetime, time, timedelta
from typing import ClassVar, Final, final
from uuid import uuid4

from app.services.channels import Channel, channels_message, require_channel
from app.services.day_builder import Kept, Sources, build_day
from app.services.day_views import DayState, view_days
from app.services.days import (
    Airing,
    Day,
    DayReadOnlyError,
    DayUnit,
    airing_of,
    day_message,
    editable_from,
    require_day,
)
from app.services.errors import ConflictError, InvalidInputError, StaleVersionError
from app.services.rules import effective_rules
from app.services.timing import Clock

MAX_DAYS_AHEAD: Final[int] = 14
SEED_BITS: Final[int] = 32

# The author of days that the daily job builds.
JOB_AUTHOR: Final[str] = "uyecast"

# Changes a locked day; the number is its first editable minute.
type Change = Callable[[Day, int], Awaitable[Day]]


@final
class DayExistsError(ConflictError):
    """The day has been built already."""

    code: ClassVar[str | None] = "day_exists"

    def __init__(self) -> None:
        super().__init__("The day is already built; rebuild it instead")


@final
class DayOutOfRangeError(InvalidInputError):
    """The date is over or too far ahead."""

    code: ClassVar[str | None] = "day_out_of_range"

    def __init__(self) -> None:
        super().__init__(f"Days are built from today up to {MAX_DAYS_AHEAD} days ahead")


@final
class ChannelArchivedError(ConflictError):
    """An archived channel has no new days."""

    code: ClassVar[str | None] = "channel_archived"

    def __init__(self) -> None:
        super().__init__("The channel is archived")


@final
@dataclass(frozen=True, slots=True)
class DayEdit:
    """Who changes which day, the version they read, and the clock that tells what is locked."""

    channel_id: int
    on: date
    version: int
    author: str
    clock: Clock


async def _lock_channel(unit: DayUnit, channel_id: int) -> Channel:
    """Lock a channel, which guards all of its days: at most one unit builds or edits them."""
    channel = await require_channel(unit.channels, channel_id, lock=True)
    if channel.archived_at is not None:
        raise ChannelArchivedError
    return channel


async def _store(
    unit: DayUnit,
    channel: Channel,
    day: Day,
    before: Day | None,
    now: datetime,
) -> DayState:
    """Write a new version of a day and, when it is ready, the message about it."""
    ready = day.is_ready(editable_from(day.on, now))
    day = replace(
        day,
        airings=tuple(sorted(day.airings, key=lambda airing: airing.start_minute)),
        status="ready" if ready else "incomplete",
        sent_version=day.version if ready else day.sent_version,
        updated_at=now,
    )
    await unit.days.save(day, before)
    if ready:
        await unit.outbox.add(day_message(channel, day))
    return (await view_days(unit, [(channel, day)], now))[0]


async def change_day(unit: DayUnit, edit: DayEdit, change: Change) -> DayState:
    """Apply a change to a day in one transaction."""
    async with unit:
        channel = await _lock_channel(unit, edit.channel_id)
        day = await require_day(unit, edit.channel_id, edit.on, lock=True)

        # After the locks: waiting for them may have taken the last seconds before a start.
        now = edit.clock()
        if day.on < now.date():
            raise DayReadOnlyError
        if day.version != edit.version:
            raise StaleVersionError
        changed = await change(day, editable_from(day.on, now))
        changed = replace(changed, version=day.version + 1, updated_by=edit.author)
        view = await _store(unit, channel, changed, day, now)
        await unit.commit()
    return view


async def _draw(unit: DayUnit, day: Day, kept: Sequence[Airing], first: int) -> Day:
    """Fill a day around what is kept, by its seed and the current rules."""
    rules = await effective_rules(unit.rules, day.channel_id, day.on)
    ids = {option.programme_id for window in rules.windows for option in window.options}
    sources = Sources(
        windows=rules.windows,
        programmes={programme.id: programme for programme in await unit.programmes.by_ids(ids)},
        episodes=await unit.episodes.ready(ids),
        history=tuple(await unit.days.scheduled(day.channel_id, ids, day.on)),
    )
    remaining = [
        Kept(a.start_minute, a.end_minute, a.programme_id, a.episode_id, a.episode_number)
        for a in kept
    ]
    plan = build_day(sources, day.on, day.seed, remaining, first)
    drawn = (
        airing_of(d.programme, d.episode, (d.start_minute, d.end_minute), manual=False)
        for d in plan.draws
    )
    return replace(day, airings=(*kept, *drawn), build_holes=plan.holes)


async def create_day(
    unit: DayUnit,
    clock: Clock,
    channel_id: int,
    on: date,
    author: str,
) -> DayState:
    """Build a day that does not exist yet."""
    async with unit:
        channel = await _lock_channel(unit, channel_id)
        now = clock()
        if not timedelta() <= on - now.date() <= timedelta(days=MAX_DAYS_AHEAD):
            raise DayOutOfRangeError
        if await unit.days.get(channel_id, on) is not None:
            raise DayExistsError
        day = Day(
            id=uuid4(),
            channel_id=channel_id,
            on=on,
            status="incomplete",
            version=1,
            seed=secrets.randbits(SEED_BITS),
            built_at=now,
            updated_at=now,
            updated_by=author,
            sent_version=None,
            build_holes=(),
            airings=(),
        )
        day = await _draw(unit, day, (), editable_from(on, now))
        view = await _store(unit, channel, day, None, now)
        await unit.commit()
    return view


async def rebuild_day(unit: DayUnit, edit: DayEdit, *, keep_manual: bool) -> DayState:
    """Draw a day again by the current rules; what is locked stays, and so may manual airings."""

    async def redraw(day: Day, first: int) -> Day:
        kept = [
            airing
            for airing in day.airings
            if airing.start_minute < first or (keep_manual and airing.manual)
        ]
        fresh = replace(day, seed=secrets.randbits(SEED_BITS), built_at=edit.clock())
        return await _draw(unit, fresh, kept, first)

    return await change_day(unit, edit, redraw)


def due_dates(now: datetime, daily_at: time) -> list[date]:
    """Return the dates that must have a day: today and, once the build time has come, tomorrow."""
    today = now.date()
    due = now.timetz().replace(tzinfo=None) >= daily_at.replace(tzinfo=None)
    return [today, today + timedelta(days=1)] if due else [today]


async def send_everything(unit: DayUnit, clock: Clock) -> int:
    """Send the channel list and every ready day from today on again; return the message count.

    Versions stay the same, so a receiver that has them all changes nothing. A day whose last open
    holes have passed becomes ready here.
    """
    async with unit:
        await unit.channels.lock_all()
        channels = await unit.channels.list(archived=None)
        await unit.outbox.add(channels_message(channels))
        sent = 1
        for channel in channels:
            if channel.archived_at is not None:
                continue
            await unit.channels.get(channel.id, lock=True)
            now = clock()
            for day in await unit.days.since(channel.id, now.date()):
                if day.is_ready(editable_from(day.on, now)):
                    ready = replace(day, status="ready", sent_version=day.version)
                    await unit.days.save(ready, day)
                    await unit.outbox.add(day_message(channel, ready))
                    sent += 1
        await unit.commit()
    return sent
