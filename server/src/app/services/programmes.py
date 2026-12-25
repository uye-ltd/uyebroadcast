from collections.abc import Collection, Sequence
from dataclasses import dataclass, replace
from datetime import datetime
from typing import ClassVar, Literal, Protocol, final
from uuid import UUID, uuid4

from app.services.catalogue import Hit, InvalidCursorError, Page, decode_cursor, encode_cursor
from app.services.covers import CoverRepository, require_cover
from app.services.errors import ConflictError, NotFoundError, StaleVersionError
from app.services.slugs import slugify, unique_slug
from app.services.timing import can_be_ready, slot_ms
from app.services.unit_of_work import UnitOfWork

type StartMode = Literal["soft", "hard"]
type Lock = Literal["share", "update"]


@final
class ProgrammeNotFoundError(NotFoundError):
    """No programme has the requested ID."""

    code: ClassVar[str | None] = "programme_not_found"

    def __init__(self) -> None:
        super().__init__("There is no such programme")


@final
class ProgrammeSlugTakenError(ConflictError):
    """Another programme has the slug."""

    code: ClassVar[str | None] = "slug_taken"

    def __init__(self) -> None:
        super().__init__("Another programme has this slug")


@final
class ProgrammeInUseError(ConflictError):
    """Windows of the rules still list the programme."""

    code: ClassVar[str | None] = "programme_in_use"

    def __init__(self) -> None:
        super().__init__("Rules use the programme; remove it from them or archive it")


@final
class ProgrammeDurationLockedError(ConflictError):
    """The length of a programme that windows use is fixed."""

    code: ClassVar[str | None] = "programme_duration_locked"

    def __init__(self) -> None:
        super().__init__("Rules use the programme; remove it from them to change its duration")


@final
class ProgrammeHasEpisodesError(ConflictError):
    """A programme with episodes can only be archived."""

    code: ClassVar[str | None] = "programme_has_episodes"

    def __init__(self) -> None:
        super().__init__("The programme has episodes; archive it instead")


@final
@dataclass(frozen=True, slots=True)
class ProgrammeData:
    """The editable fields of a programme; a missing slug is derived or kept."""

    title: str
    slug: str | None
    description: str
    color: str
    cover_id: UUID | None
    duration_minutes: int
    start_mode: StartMode


@final
@dataclass(frozen=True, slots=True)
class Programme:
    """A programme that episodes belong to."""

    id: UUID
    title: str
    slug: str
    description: str
    color: str
    cover_id: UUID | None
    duration_minutes: int
    start_mode: StartMode
    version: int = 1
    archived_at: datetime | None = None


@final
@dataclass(frozen=True, slots=True)
class ProgrammeView:
    """A programme with the number suggested for its next episode."""

    programme: Programme
    next_episode_number: int


@final
@dataclass(frozen=True, slots=True)
class ProgrammeChange:
    """A changed programme and the episodes that returned to draft because of it."""

    view: ProgrammeView
    demoted_episodes: tuple[int, ...] = ()


@final
@dataclass(frozen=True, slots=True)
class ReadyTotals:
    """What decides whether a ready episode may stay ready."""

    id: UUID
    number: int
    track_count: int
    without_duration: int
    total_ms: int


class ProgrammeRepository(Protocol):
    """Store programmes within a unit of work."""

    async def get(self, programme_id: UUID, lock: Lock | None = None) -> Programme | None:
        """Find a programme, optionally locking its row until the unit ends."""
        ...

    async def by_ids(self, ids: Collection[UUID]) -> Sequence[Programme]:
        """Return the programmes that exist among the IDs, share-locked."""
        ...

    async def add(self, programme: Programme) -> None:
        """Stage a new programme."""
        ...

    async def update(self, programme: Programme) -> None:
        """Write every field of a programme."""
        ...

    async def delete(self, programme_id: UUID) -> None:
        """Remove a programme that nothing refers to."""
        ...

    async def search(
        self,
        q: str | None,
        archived: bool | None,
        after: tuple[str, UUID] | None,
        limit: int,
    ) -> Sequence[Hit[Programme]]:
        """Return programmes by (lowercase title, ID)."""
        ...

    async def slugs_like(self, base: str) -> set[str]:
        """Return the slugs that start with the base."""
        ...

    async def in_rules(self, programme_id: UUID) -> bool:
        """Report whether a window of any channel lists the programme."""
        ...


class ProgrammeEpisodes(Protocol):
    """What programmes need to know about their episodes."""

    async def next_numbers(self, programme_ids: Collection[UUID]) -> dict[UUID, int]:
        """Return the highest episode number plus one of every programme with episodes."""
        ...

    async def ready_totals(self, programme_id: UUID) -> Sequence[ReadyTotals]:
        """Return the ready episodes of a programme with their totals."""
        ...

    async def set_draft(self, episode_ids: Collection[UUID]) -> None:
        """Return episodes to draft and raise their versions."""
        ...


class ProgrammeUnit(UnitOfWork, Protocol):
    """A unit of work over programmes."""

    @property
    def programmes(self) -> ProgrammeRepository:
        """Return the programmes of this unit."""
        ...

    @property
    def episodes(self) -> ProgrammeEpisodes:
        """Return the episodes of this unit."""
        ...

    @property
    def covers(self) -> CoverRepository:
        """Return the covers of this unit."""
        ...


async def _view(unit: ProgrammeUnit, programme: Programme) -> ProgrammeView:
    numbers = await unit.episodes.next_numbers([programme.id])
    return ProgrammeView(programme, numbers.get(programme.id, 1))


async def _require(unit: ProgrammeUnit, programme_id: UUID, lock: Lock | None) -> Programme:
    programme = await unit.programmes.get(programme_id, lock)
    if programme is None:
        raise ProgrammeNotFoundError
    return programme


async def _current(unit: ProgrammeUnit, programme_id: UUID, version: int) -> Programme:
    programme = await _require(unit, programme_id, "update")
    if programme.version != version:
        raise StaleVersionError
    return programme


async def _free_slug(unit: ProgrammeUnit, requested: str | None, title: str) -> str:
    base = requested or slugify(title) or "programme"
    taken = await unit.programmes.slugs_like(base)
    if requested is None:
        return unique_slug(base, taken)
    if requested in taken:
        raise ProgrammeSlugTakenError
    return requested


async def create_programme(unit: ProgrammeUnit, data: ProgrammeData) -> ProgrammeView:
    """Create a programme with a slug derived from the title unless one is given."""
    async with unit:
        await require_cover(unit.covers, data.cover_id)
        programme = Programme(
            id=uuid4(),
            title=data.title,
            slug=await _free_slug(unit, data.slug, data.title),
            description=data.description,
            color=data.color,
            cover_id=data.cover_id,
            duration_minutes=data.duration_minutes,
            start_mode=data.start_mode,
        )
        await unit.programmes.add(programme)
        await unit.commit()
    return ProgrammeView(programme, 1)


async def _demote_unfit(unit: ProgrammeUnit, programme: Programme) -> tuple[int, ...]:
    slot = slot_ms(programme.duration_minutes)
    unfit = [
        item
        for item in await unit.episodes.ready_totals(programme.id)
        if not can_be_ready(item.track_count, item.without_duration, item.total_ms, slot)
    ]
    await unit.episodes.set_draft([item.id for item in unfit])
    return tuple(sorted(item.number for item in unfit))


async def update_programme(
    unit: ProgrammeUnit,
    programme_id: UUID,
    version: int,
    data: ProgrammeData,
) -> ProgrammeChange:
    """Replace the fields of a programme; a new duration rechecks its ready episodes."""
    async with unit:
        current = await _current(unit, programme_id, version)
        await require_cover(unit.covers, data.cover_id)
        slug = current.slug
        if data.slug is not None and data.slug != slug:
            slug = await _free_slug(unit, data.slug, data.title)
        programme = replace(
            current,
            title=data.title,
            slug=slug,
            description=data.description,
            color=data.color,
            cover_id=data.cover_id,
            duration_minutes=data.duration_minutes,
            start_mode=data.start_mode,
            version=version + 1,
        )
        resized = programme.duration_minutes != current.duration_minutes
        if resized and await unit.programmes.in_rules(programme_id):
            raise ProgrammeDurationLockedError
        await unit.programmes.update(programme)
        demoted: tuple[int, ...] = ()
        if resized:
            demoted = await _demote_unfit(unit, programme)
        view = await _view(unit, programme)
        await unit.commit()
    return ProgrammeChange(view, demoted)


async def set_archived(
    unit: ProgrammeUnit,
    programme_id: UUID,
    at: datetime | None,
) -> ProgrammeView:
    """Archive a programme at the given time, or bring it back with None."""
    async with unit:
        programme = await _require(unit, programme_id, "update")
        if (programme.archived_at is None) != (at is None):
            programme = replace(programme, archived_at=at, version=programme.version + 1)
            await unit.programmes.update(programme)
        view = await _view(unit, programme)
        await unit.commit()
    return view


async def delete_programme(unit: ProgrammeUnit, programme_id: UUID, version: int) -> None:
    """Delete a programme that has no episodes and that no rule lists."""
    async with unit:
        await _current(unit, programme_id, version)
        if await unit.episodes.next_numbers([programme_id]):
            raise ProgrammeHasEpisodesError
        if await unit.programmes.in_rules(programme_id):
            raise ProgrammeInUseError
        await unit.programmes.delete(programme_id)
        await unit.commit()


async def get_programme(unit: ProgrammeUnit, programme_id: UUID) -> ProgrammeView:
    """Return one programme."""
    async with unit:
        return await _view(unit, await _require(unit, programme_id, None))


def _after(cursor: str | None) -> tuple[str, UUID] | None:
    if cursor is None:
        return None
    title, programme_id = decode_cursor(cursor, (str, str))
    try:
        return str(title), UUID(str(programme_id))
    except ValueError as error:
        raise InvalidCursorError from error


async def list_programmes(
    unit: ProgrammeUnit,
    q: str | None,
    archived: bool | None,
    cursor: str | None,
    limit: int,
) -> Page[ProgrammeView]:
    """Return one page of programmes by title."""
    after = _after(cursor)
    async with unit:
        hits = await unit.programmes.search((q or "").strip() or None, archived, after, limit + 1)
        numbers = await unit.episodes.next_numbers([hit.item.id for hit in hits])
    more = len(hits) > limit
    hits = hits[:limit]
    return Page(
        tuple(ProgrammeView(hit.item, numbers.get(hit.item.id, 1)) for hit in hits),
        encode_cursor(hits[-1].position) if more else None,
    )
