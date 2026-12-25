from collections.abc import Sequence
from dataclasses import dataclass, replace
from typing import ClassVar, final
from uuid import UUID

from app.services.catalogue import Catalogue
from app.services.day_planning import DayEdit, change_day
from app.services.day_views import DayState
from app.services.days import (
    Airing,
    AiringBoundsError,
    AiringLockedError,
    AiringsOverlapError,
    Day,
    DayUnit,
    airing_of,
    find_airing,
    require_day,
)
from app.services.episodes import EpisodeNotFoundError, ReadyEpisode, resolve_tracks
from app.services.errors import ConflictError, StaleVersionError
from app.services.programmes import Programme, ProgrammeNotFoundError, StartMode
from app.services.windows import DAY_MINUTES


@final
class EpisodeDraftError(ConflictError):
    """A draft cannot go on air."""

    code: ClassVar[str | None] = "episode_is_draft"

    def __init__(self) -> None:
        super().__init__("Only a ready episode can go on air")


@final
class EpisodeDeletedError(ConflictError):
    """The episode of an airing no longer exists."""

    code: ClassVar[str | None] = "episode_deleted"

    def __init__(self) -> None:
        super().__init__("The episode was deleted; the airing keeps its copy")


@final
class ProgrammeArchivedError(ConflictError):
    """An archived programme gets no new airings."""

    code: ClassVar[str | None] = "programme_archived"

    def __init__(self) -> None:
        super().__init__("The programme is archived")


@final
@dataclass(frozen=True, slots=True)
class Slot:
    """When and how an airing starts, and when it ends."""

    start_minute: int
    end_minute: int
    start_mode: StartMode


@final
@dataclass(frozen=True, slots=True)
class NewAiring:
    """An episode to put into a day."""

    episode_id: UUID
    start_minute: int

    # None for the length of the programme.
    end_minute: int | None

    # The airings that may be removed to make room.
    replaces: frozenset[UUID]


def _unlocked(day: Day, airing_id: UUID, first: int) -> Airing:
    airing = find_airing(day, airing_id)
    if airing.start_minute < first:
        raise AiringLockedError
    return airing


def _with(day: Day, *changed: Airing) -> Day:
    """Put back changed airings, now marked as manual."""
    by_id = {airing.id: replace(airing, manual=True) for airing in changed}
    return replace(day, airings=tuple(by_id.get(a.id, a) for a in day.airings))


def _place(day: Day, airing: Airing, first: int) -> tuple[Airing, ...]:
    """Check the time of an airing and return the other airings in its way."""
    if not 0 <= airing.start_minute < airing.end_minute <= DAY_MINUTES:
        raise AiringBoundsError
    if airing.start_minute < first:
        raise AiringLockedError
    return tuple(
        other
        for other in day.airings
        if other.id != airing.id
        and other.start_minute < airing.end_minute
        and airing.start_minute < other.end_minute
    )


async def _source(unit: DayUnit, episode_id: UUID) -> tuple[Programme, ReadyEpisode]:
    """Lock and return a ready episode with its programme."""
    found = await unit.episodes.get(episode_id)
    if found is None:
        raise EpisodeNotFoundError
    programme = await unit.programmes.get(found.programme_id, "share")
    episode = await unit.episodes.get(episode_id, lock=True)
    if programme is None:
        raise ProgrammeNotFoundError
    if episode is None:
        raise EpisodeNotFoundError
    if episode.status != "ready":
        raise EpisodeDraftError
    return programme, ReadyEpisode(episode, await unit.episodes.tracks(episode_id))


async def _new_source(unit: DayUnit, episode_id: UUID) -> tuple[Programme, ReadyEpisode]:
    programme, source = await _source(unit, episode_id)
    if programme.archived_at is not None:
        raise ProgrammeArchivedError
    return programme, source


async def insert_airing(unit: DayUnit, edit: DayEdit, new: NewAiring) -> DayState:
    """Put an episode into a hole, or in place of the airings the caller names."""

    async def change(day: Day, first: int) -> Day:
        programme, source = await _new_source(unit, new.episode_id)
        end = new.end_minute
        if end is None:
            end = new.start_minute + programme.duration_minutes
        airing = airing_of(programme, source, (new.start_minute, end), manual=True)
        in_the_way = _place(day, airing, first)
        if any(other.start_minute < first for other in in_the_way):
            raise AiringLockedError
        unexpected = [other for other in in_the_way if other.id not in new.replaces]
        if unexpected:
            raise AiringsOverlapError(unexpected)
        kept = (other for other in day.airings if other not in in_the_way)
        return replace(day, airings=(*kept, airing))

    return await change_day(unit, edit, change)


async def delete_airing(
    unit: DayUnit,
    edit: DayEdit,
    airing_id: UUID,
) -> DayState:
    """Remove an airing, leaving a hole."""

    async def change(day: Day, first: int) -> Day:
        gone = _unlocked(day, airing_id, first)
        return replace(day, airings=tuple(a for a in day.airings if a is not gone))

    return await change_day(unit, edit, change)


async def change_slot(
    unit: DayUnit,
    edit: DayEdit,
    airing_id: UUID,
    slot: Slot,
) -> DayState:
    """Move or stretch an airing within free time, or change how it starts."""

    async def change(day: Day, first: int) -> Day:
        airing = replace(
            _unlocked(day, airing_id, first),
            start_minute=slot.start_minute,
            end_minute=slot.end_minute,
            start_mode=slot.start_mode,
        )
        in_the_way = _place(day, airing, first)
        if in_the_way:
            raise AiringsOverlapError(in_the_way)
        return _with(day, airing)

    return await change_day(unit, edit, change)


def _moved(airing: Airing, start_minute: int) -> Airing:
    length = airing.end_minute - airing.start_minute
    return replace(airing, start_minute=start_minute, end_minute=start_minute + length)


async def swap_airings(
    unit: DayUnit,
    edit: DayEdit,
    airing_id: UUID,
    other_id: UUID,
) -> DayState:
    """Exchange two airings; those between them shift when the lengths differ."""

    async def change(day: Day, first: int) -> Day:
        pair = [_unlocked(day, identifier, first) for identifier in (airing_id, other_id)]
        early, late = sorted(pair, key=lambda airing: airing.start_minute)
        if early.id == late.id:
            return day
        between = [
            airing
            for airing in day.airings
            if early.end_minute <= airing.start_minute < late.start_minute
        ]
        earliest = _moved(late, early.start_minute)
        shift = earliest.end_minute - early.end_minute
        return _with(
            day,
            earliest,
            *((_moved(airing, airing.start_minute + shift) for airing in between) if shift else ()),
            _moved(early, late.end_minute - (early.end_minute - early.start_minute)),
        )

    return await change_day(unit, edit, change)


def _recopied(airing: Airing, programme: Programme, source: ReadyEpisode) -> Airing:
    """Copy an episode into the slot of an airing."""
    copy = airing_of(
        programme,
        source,
        (airing.start_minute, airing.end_minute),
        manual=airing.manual,
    )
    return replace(copy, id=airing.id, start_mode=airing.start_mode)


async def replace_episode(
    unit: DayUnit,
    edit: DayEdit,
    airing_id: UUID,
    episode_id: UUID,
) -> DayState:
    """Air another episode in the slot; another programme brings its own start mode."""

    async def change(day: Day, first: int) -> Day:
        airing = _unlocked(day, airing_id, first)
        programme, source = await _new_source(unit, episode_id)
        copy = _recopied(airing, programme, source)
        if programme.id != airing.programme_id:
            copy = replace(copy, start_mode=programme.start_mode)
        return _with(day, copy)

    return await change_day(unit, edit, change)


async def refresh_airing(
    unit: DayUnit,
    edit: DayEdit,
    airing_id: UUID,
) -> DayState:
    """Copy the current state of the episode into its airing."""

    async def change(day: Day, first: int) -> Day:
        airing = _unlocked(day, airing_id, first)
        if airing.episode_id is None:
            raise EpisodeDeletedError
        copy = _recopied(airing, *await _source(unit, airing.episode_id))
        return replace(day, airings=tuple(copy if a is airing else a for a in day.airings))

    return await change_day(unit, edit, change)


async def replace_airing_tracks(
    unit: DayUnit,
    catalogue: Catalogue,
    edit: DayEdit,
    airing_id: UUID,
    keys: Sequence[str],
) -> DayState:
    """Set the tracks of one airing; its episode stays as it is."""
    async with unit:
        stored = await require_day(unit, edit.channel_id, edit.on)
    if stored.version != edit.version:
        raise StaleVersionError
    tracks = await resolve_tracks(catalogue, find_airing(stored, airing_id).tracks, keys)

    async def change(day: Day, first: int) -> Day:
        return _with(day, replace(_unlocked(day, airing_id, first), tracks=tracks))

    return await change_day(unit, edit, change)
