from datetime import UTC, date, datetime, time, timedelta

import pytest

from app.services.day_planning import due_dates
from app.services.days import Hole, editable_from, find_holes

ON = date(2027, 1, 4)
MIDNIGHT = datetime(2027, 1, 4, tzinfo=UTC)


@pytest.mark.parametrize(
    ("now", "first"),
    [
        (MIDNIGHT - timedelta(hours=1), 0),
        (MIDNIGHT - timedelta(seconds=61), 0),
        # What starts in exactly a minute is locked.
        (MIDNIGHT - timedelta(seconds=60), 1),
        (MIDNIGHT, 2),
        (MIDNIGHT + timedelta(hours=10, seconds=59), 602),
        (MIDNIGHT + timedelta(hours=23, minutes=59), 1440),
        (MIDNIGHT + timedelta(days=3), 1440),
    ],
)
def test_the_last_minute_before_a_start_is_locked(now: datetime, first: int) -> None:
    assert editable_from(ON, now) == first


def test_holes_are_split_by_reason() -> None:
    reasons = [Hole(0, 60, "no_episode"), Hole(60, 120, "no_episode"), Hole(300, 400, "missed")]

    assert find_holes([(20, 30), (90, 200), (250, 1440)], reasons, "removed") == (
        Hole(0, 20, "no_episode"),
        Hole(30, 60, "no_episode"),
        Hole(60, 90, "no_episode"),
        Hole(200, 250, "removed"),
    )
    assert find_holes([], [], "uncovered") == (Hole(0, 1440, "uncovered"),)
    assert find_holes([(0, 1440)], reasons, "removed") == ()


@pytest.mark.parametrize(
    ("hole", "blocking"),
    [
        (Hole(0, 60, "removed"), False),
        (Hole(0, 61, "removed"), True),
        (Hole(100, 200, "uncovered"), True),
        (Hole(100, 200, "missed"), False),
    ],
)
def test_only_time_that_can_still_be_filled_blocks(hole: Hole, blocking: bool) -> None:
    assert hole.blocks(60) is blocking


def test_tomorrow_is_due_from_the_build_time_on() -> None:
    tomorrow = ON + timedelta(days=1)

    assert due_dates(MIDNIGHT + timedelta(hours=8, minutes=59), time(9)) == [ON]
    assert due_dates(MIDNIGHT + timedelta(hours=9), time(9)) == [ON, tomorrow]
