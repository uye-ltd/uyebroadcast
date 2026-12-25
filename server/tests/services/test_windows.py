import random
from uuid import uuid4

import pytest

from app.services.rules import (
    DuplicateOptionError,
    UnknownProgrammeError,
    WeightsError,
    WindowBoundsError,
    WindowLengthError,
    WindowsOverlapError,
    check_windows,
)
from app.services.windows import Option, Window, gaps, overlap


def window(start: int, end: int) -> Window:
    return Window(start, end, ())


@pytest.mark.parametrize("seed", range(50))
def test_gaps_and_overlaps_agree_with_counting_minutes(seed: int) -> None:
    source = random.Random(seed)  # noqa: S311  # reproducible cases
    windows = []
    for _ in range(source.randint(0, 6)):
        start = source.randrange(0, 1439)
        windows.append(window(start, source.randint(start + 1, min(start + 300, 1440))))
    covered = [sum(w.start_minute <= m < w.end_minute for w in windows) for m in range(1440)]

    found = {m for gap in gaps(windows) for m in range(gap.start_minute, gap.end_minute)}

    assert found == {m for m, count in enumerate(covered) if count == 0}
    assert overlap(windows) is (max(covered) > 1)


def test_touching_windows_fill_a_day() -> None:
    windows = [window(720, 1440), window(0, 720)]

    assert gaps(windows) == ()
    assert not overlap(windows)


@pytest.mark.parametrize("seed", range(50))
def test_weights_must_add_up(seed: int) -> None:
    source = random.Random(seed)  # noqa: S311  # reproducible cases
    weights = [source.randint(1, 100) for _ in range(source.randint(1, 4))]
    options = tuple(Option(uuid4(), weight, "random", 0) for weight in weights)
    durations = {option.programme_id: 60 for option in options}
    windows = [Window(0, 60, options)]

    if sum(weights) == 100:
        check_windows(windows, durations)
    else:
        with pytest.raises(WeightsError):
            check_windows(windows, durations)


def test_every_rule_has_its_error() -> None:
    one = Option(uuid4(), 100, "newest", 1)
    half = Option(one.programme_id, 50, "newest", 1)
    known = {one.programme_id: 60}

    for windows, durations, error in (
        ([Window(60, 60, (one,))], known, WindowBoundsError),
        ([Window(0, 60, (one,)), Window(59, 119, (one,))], known, WindowsOverlapError),
        ([Window(0, 60, (half, half))], known, DuplicateOptionError),
        ([Window(0, 60, (one,))], {}, UnknownProgrammeError),
        ([Window(0, 61, (one,))], known, WindowLengthError),
    ):
        with pytest.raises(error):
            check_windows(windows, durations)
