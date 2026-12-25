from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import date
from typing import ClassVar, Final, Literal, Protocol, final
from uuid import UUID

from app.services.channels import ChannelRepository, require_channel
from app.services.errors import ConflictError, InvalidInputError, NotFoundError, StaleVersionError
from app.services.programmes import Programme, ProgrammeRepository
from app.services.unit_of_work import UnitOfWork
from app.services.windows import TOTAL_WEIGHT, DayRules, Gap, Window, gaps, ordered, overlap

type WarningCode = Literal["programme_archived", "no_ready_episodes"]

WEEKDAYS: Final[int] = 7


@final
class SpecialDateNotFoundError(NotFoundError):
    """The channel follows its weekly template on this date."""

    code: ClassVar[str | None] = "special_date_not_found"

    def __init__(self) -> None:
        super().__init__("The channel has no special rules for this date")


@final
class SpecialDateExistsError(ConflictError):
    """The date already has its own rules."""

    code: ClassVar[str | None] = "special_date_exists"

    def __init__(self) -> None:
        super().__init__("The channel already has special rules for this date")


@final
class WindowBoundsError(InvalidInputError):
    """A window does not end after it starts."""

    code: ClassVar[str | None] = "window_bounds"

    def __init__(self) -> None:
        super().__init__("A window ends after it starts and does not cross midnight")


@final
class WindowsOverlapError(InvalidInputError):
    """Two windows of a day share a minute."""

    code: ClassVar[str | None] = "windows_overlap"

    def __init__(self) -> None:
        super().__init__("Windows of one day must not overlap")


@final
class WeightsError(InvalidInputError):
    """The chances of a window do not add up."""

    code: ClassVar[str | None] = "weights_not_100"

    def __init__(self) -> None:
        super().__init__("The weights of every window must add up to 100")


@final
class DuplicateOptionError(InvalidInputError):
    """A window lists a programme twice."""

    code: ClassVar[str | None] = "duplicate_programme"

    def __init__(self) -> None:
        super().__init__("A window lists every programme once")


@final
class UnknownProgrammeError(InvalidInputError):
    """An option names no programme."""

    code: ClassVar[str | None] = "unknown_programme"

    def __init__(self) -> None:
        super().__init__("There is no programme with one of the IDs")


@final
class WindowLengthError(InvalidInputError):
    """A programme does not fill the window."""

    code: ClassVar[str | None] = "window_length_mismatch"

    def __init__(self) -> None:
        super().__init__("A window is as long as each of its programmes")


@final
@dataclass(frozen=True, slots=True)
class RuleWarning:
    """An option that may leave its window empty."""

    code: WarningCode
    programme_id: UUID
    start_minute: int


@final
@dataclass(frozen=True, slots=True)
class DayView:
    """The rules of a day with what they leave uncovered."""

    rules: DayRules
    gaps: tuple[Gap, ...]
    warnings: tuple[RuleWarning, ...]


@final
@dataclass(frozen=True, slots=True)
class ChannelRules:
    """The seven weekday templates and the special dates of a channel."""

    weekdays: tuple[DayView, ...]
    dates: tuple[DayView, ...]


@final
@dataclass(frozen=True, slots=True)
class DayRef:
    """A weekday template or a special date of a channel."""

    channel_id: int
    weekday: int | None = None
    on: date | None = None


class RuleRepository(Protocol):
    """Store the rules of channels within a unit of work."""

    async def days(self, channel_id: int, since: date | None) -> Sequence[DayRules]:
        """Return the saved weekdays and the special dates from `since` on."""
        ...

    async def day(self, ref: DayRef) -> DayRules | None:
        """Return the saved rules of a weekday or of a date."""
        ...

    async def save(self, rules: DayRules, durations: Mapping[UUID, int]) -> None:
        """Replace the rules of a day; `durations` holds the length of every programme."""
        ...

    async def delete(self, ref: DayRef) -> None:
        """Remove the rules of a day."""
        ...


class ReadyCounts(Protocol):
    """Count the episodes that may go on air."""

    async def ready_counts(self, programme_ids: Collection[UUID]) -> Mapping[UUID, int]:
        """Return the number of ready episodes of every programme that has one."""
        ...


class RuleUnit(UnitOfWork, Protocol):
    """A unit of work over rules."""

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
    def episodes(self) -> ReadyCounts:
        """Return the episodes of this unit."""
        ...


def _unsaved(ref: DayRef) -> DayRules:
    return DayRules(ref.channel_id, ref.weekday, ref.on, version=0)


def _programme_ids(days: Sequence[DayRules]) -> set[UUID]:
    return {o.programme_id for day in days for window in day.windows for o in window.options}


async def _views(unit: RuleUnit, days: Sequence[DayRules]) -> list[DayView]:
    ids = _programme_ids(days)
    programmes = {p.id: p for p in await unit.programmes.by_ids(ids)}
    ready = await unit.episodes.ready_counts(ids)
    return [DayView(day, gaps(day.windows), _warnings(day, programmes, ready)) for day in days]


def _warnings(
    day: DayRules,
    programmes: Mapping[UUID, Programme],
    ready: Mapping[UUID, int],
) -> tuple[RuleWarning, ...]:
    found: list[RuleWarning] = []
    for window in day.windows:
        for option in window.options:
            identifier = option.programme_id
            if programmes[identifier].archived_at is not None:
                found.append(RuleWarning("programme_archived", identifier, window.start_minute))
            if not ready.get(identifier):
                found.append(RuleWarning("no_ready_episodes", identifier, window.start_minute))
    return tuple(found)


def check_windows(windows: Sequence[Window], durations: Mapping[UUID, int]) -> None:
    """Refuse windows that break a rule; `durations` holds the known programmes."""
    if any(window.length <= 0 for window in windows):
        raise WindowBoundsError
    if overlap(windows):
        raise WindowsOverlapError
    for window in windows:
        ids = [option.programme_id for option in window.options]
        if len(ids) != len(set(ids)):
            raise DuplicateOptionError
        if sum(option.weight for option in window.options) != TOTAL_WEIGHT:
            raise WeightsError
        if not durations.keys() >= set(ids):
            raise UnknownProgrammeError
        if any(durations[identifier] != window.length for identifier in ids):
            raise WindowLengthError


async def _save(unit: RuleUnit, rules: DayRules) -> DayRules:
    """Check and write the rules of a day of a locked channel."""
    programmes = await unit.programmes.by_ids(_programme_ids([rules]))
    durations = {programme.id: programme.duration_minutes for programme in programmes}
    check_windows(rules.windows, durations)
    saved = replace(rules, windows=ordered(rules.windows))
    await unit.rules.save(saved, durations)
    return saved


async def channel_rules(unit: RuleUnit, channel_id: int, since: date | None) -> ChannelRules:
    """Return the template and the special dates of a channel."""
    async with unit:
        await require_channel(unit.channels, channel_id)
        saved = await unit.rules.days(channel_id, since)
        template = {day.weekday: day for day in saved if day.weekday is not None}
        weekdays = [
            template.get(number) or _unsaved(DayRef(channel_id, weekday=number))
            for number in range(WEEKDAYS)
        ]
        views = await _views(unit, [*weekdays, *(day for day in saved if day.on is not None)])
    return ChannelRules(tuple(views[:WEEKDAYS]), tuple(views[WEEKDAYS:]))


async def replace_day(
    unit: RuleUnit,
    ref: DayRef,
    version: int,
    windows: Sequence[Window],
) -> DayView:
    """Replace all windows of a weekday or of a special date."""
    async with unit:
        await require_channel(unit.channels, ref.channel_id, lock=True)
        current = await unit.rules.day(ref)
        if current is None and ref.on is not None:
            raise SpecialDateNotFoundError
        current = current or _unsaved(ref)
        if current.version != version:
            raise StaleVersionError
        saved = await _save(unit, replace(current, version=version + 1, windows=tuple(windows)))
        view = (await _views(unit, [saved]))[0]
        await unit.commit()
    return view


async def copy_weekday(
    unit: RuleUnit,
    ref: DayRef,
    version: int,
    targets: Mapping[int, int],
) -> None:
    """Copy a weekday template onto others; `targets` maps each weekday to its version."""
    async with unit:
        await require_channel(unit.channels, ref.channel_id, lock=True)
        source = await unit.rules.day(ref) or _unsaved(ref)
        if source.version != version:
            raise StaleVersionError
        for weekday, expected in targets.items():
            if weekday == ref.weekday:
                continue
            target_ref = DayRef(ref.channel_id, weekday=weekday)
            target = await unit.rules.day(target_ref) or _unsaved(target_ref)
            if target.version != expected:
                raise StaleVersionError
            await _save(unit, replace(target, version=expected + 1, windows=source.windows))
        await unit.commit()


async def create_date(unit: RuleUnit, channel_id: int, on: date, *, copy: bool) -> DayView:
    """Give a date its own rules, empty or copied from the template of its weekday."""
    async with unit:
        await require_channel(unit.channels, channel_id, lock=True)
        ref = DayRef(channel_id, on=on)
        if await unit.rules.day(ref) is not None:
            raise SpecialDateExistsError
        template = None
        if copy:
            template = await unit.rules.day(DayRef(channel_id, weekday=on.weekday()))
        windows = () if template is None else template.windows
        saved = await _save(unit, DayRules(channel_id, None, on, 1, windows))
        view = (await _views(unit, [saved]))[0]
        await unit.commit()
    return view


async def delete_date(unit: RuleUnit, channel_id: int, on: date, version: int) -> None:
    """Return a date to the weekly template."""
    async with unit:
        await require_channel(unit.channels, channel_id, lock=True)
        ref = DayRef(channel_id, on=on)
        current = await unit.rules.day(ref)
        if current is None:
            raise SpecialDateNotFoundError
        if current.version != version:
            raise StaleVersionError
        await unit.rules.delete(ref)
        await unit.commit()


async def effective_rules(rules: RuleRepository, channel_id: int, on: date) -> DayRules:
    """Return the windows a date follows: its special rules, else its weekday's template."""
    special = await rules.day(DayRef(channel_id, on=on))
    if special is not None:
        return special
    ref = DayRef(channel_id, weekday=on.weekday())
    return await rules.day(ref) or _unsaved(ref)
