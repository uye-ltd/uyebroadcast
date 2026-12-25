from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from itertools import pairwise
from typing import Final, Literal, final
from uuid import UUID

type Pick = Literal["random", "in_order", "newest"]

DAY_MINUTES: Final[int] = 24 * 60
TOTAL_WEIGHT: Final[int] = 100


@final
@dataclass(frozen=True, slots=True)
class Option:
    """A programme that may air in a window."""

    programme_id: UUID

    # The chance of the programme, in percent of its window.
    weight: int

    pick: Pick

    # An episode does not repeat within this many days.
    rest_days: int


@final
@dataclass(frozen=True, slots=True)
class Window:
    """A part of a UTC day that one airing fills, in minutes from midnight."""

    start_minute: int
    end_minute: int
    options: tuple[Option, ...]

    @property
    def length(self) -> int:
        """Return the minutes of the window."""
        return self.end_minute - self.start_minute


@final
@dataclass(frozen=True, slots=True)
class DayRules:
    """The windows of a weekday template (0 is Monday) or of a special date."""

    channel_id: int
    weekday: int | None
    on: date | None

    # 0 for a weekday that was never saved.
    version: int

    windows: tuple[Window, ...] = ()


@final
@dataclass(frozen=True, slots=True)
class Gap:
    """A part of a day that no window covers."""

    start_minute: int
    end_minute: int


def ordered(windows: Sequence[Window]) -> tuple[Window, ...]:
    """Sort windows by their start."""
    return tuple(sorted(windows, key=lambda window: (window.start_minute, window.end_minute)))


def overlap(windows: Sequence[Window]) -> bool:
    """Report whether any two windows share a minute."""
    return any(a.end_minute > b.start_minute for a, b in pairwise(ordered(windows)))


def gaps(windows: Sequence[Window]) -> tuple[Gap, ...]:
    """Return the minutes of the day that no window covers."""
    found: list[Gap] = []
    covered = 0
    for window in ordered(windows):
        if window.start_minute > covered:
            found.append(Gap(covered, window.start_minute))
        covered = max(covered, window.end_minute)
    if covered < DAY_MINUTES:
        found.append(Gap(covered, DAY_MINUTES))
    return tuple(found)
