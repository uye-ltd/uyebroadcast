import random
from collections import Counter
from collections.abc import Sequence
from datetime import UTC, date, datetime, timedelta
from itertools import pairwise
from uuid import UUID

import pytest

from app.services.day_builder import Kept, Plan, Sources, build_day
from app.services.days import Hole, Scheduled
from app.services.episodes import Episode, ReadyEpisode
from app.services.programmes import Programme
from app.services.windows import DAY_MINUTES, Option, Pick, Window

ON = date(2027, 1, 4)


def programme(number: int, minutes: int = 60, *, archived: bool = False) -> Programme:
    return Programme(
        id=UUID(int=number),
        title=f"P{number}",
        slug=f"p{number}",
        description="",
        color="#000000",
        cover_id=None,
        duration_minutes=minutes,
        start_mode="soft",
        archived_at=datetime(2026, 1, 1, tzinfo=UTC) if archived else None,
    )


def episodes(owner: Programme, *numbers: int) -> list[ReadyEpisode]:
    return [
        ReadyEpisode(
            Episode(episode_id(owner, n), owner.id, n, None, "", None, "ready", 1, "demo"),
            (),
        )
        for n in numbers
    ]


def episode_id(owner: Programme, number: int) -> UUID:
    return UUID(int=owner.id.int * 1000 + number)


def option(owner: Programme, weight: int = 100, pick: Pick = "in_order", rest: int = 0) -> Option:
    return Option(owner.id, weight, pick, rest)


def aired(owner: Programme, number: int, days: int, minute: int = 0) -> Scheduled:
    return Scheduled(
        owner.id,
        episode_id(owner, number),
        number,
        ON + timedelta(days=days),
        minute,
    )


def sources(
    windows: Sequence[Window],
    *owned: tuple[Programme, Sequence[ReadyEpisode]],
    history: Sequence[Scheduled] = (),
) -> Sources:
    return Sources(
        windows=tuple(windows),
        programmes={owner.id: owner for owner, _ in owned},
        episodes={owner.id: items for owner, items in owned if items},
        history=tuple(history),
    )


def hourly(*options: Option) -> list[Window]:
    return [Window(start, start + 60, options) for start in range(0, DAY_MINUTES, 60)]


def numbers(plan: Plan) -> list[int]:
    return [draw.episode.episode.number for draw in plan.draws]


def test_the_shares_of_two_programmes() -> None:
    often, seldom = programme(1), programme(2)
    given = sources(
        hourly(option(often, 70, "random"), option(seldom, 30, "random")),
        (often, episodes(often, 1, 2, 3)),
        (seldom, episodes(seldom, 1, 2, 3)),
    )

    drawn: Counter[UUID] = Counter()
    picked: Counter[int] = Counter()
    for seed in range(250):
        plan = build_day(given, ON, seed)
        drawn.update(draw.programme.id for draw in plan.draws)
        picked.update(numbers(plan))

    assert drawn.total() == 6000
    assert drawn[often.id] / 6000 == pytest.approx(0.7, abs=0.02)
    for count in picked.values():
        assert count / 6000 == pytest.approx(1 / 3, abs=0.02)


def test_the_weights_of_unusable_programmes_are_shared_out() -> None:
    a, b, empty, archived = programme(1), programme(2), programme(3), programme(4, archived=True)
    given = sources(
        hourly(option(a, 20), option(b, 10), option(empty, 40), option(archived, 30)),
        (a, episodes(a, 1)),
        (b, episodes(b, 1)),
        (empty, []),
        (archived, episodes(archived, 1)),
    )

    drawn = Counter(d.programme.id for s in range(250) for d in build_day(given, ON, s).draws)

    assert set(drawn) == {a.id, b.id}
    assert drawn[a.id] / drawn.total() == pytest.approx(2 / 3, abs=0.02)


@pytest.mark.parametrize("seed", range(60))
def test_every_minute_is_an_airing_or_a_hole(seed: int) -> None:
    chance = random.Random(seed)  # noqa: S311  # reproducible cases
    owned = [
        (owner, episodes(owner, *range(1, chance.randint(1, 5))))
        for owner in (programme(n, archived=chance.random() < 0.2) for n in range(1, 5))
    ]
    windows, start = [], 0
    while start < DAY_MINUTES:
        end = min(start + chance.randint(30, 200), DAY_MINUTES)
        if chance.random() < 0.8:
            picks: list[Pick] = ["random", "in_order", "newest"]
            options = tuple(
                option(owner, 25, chance.choice(picks), chance.randint(0, 3)) for owner, _ in owned
            )
            windows.append(Window(start, end, options))
        start = end
    history = [
        aired(chance.choice(owned)[0], chance.randint(1, 5), chance.choice((-2, -1, 1, 2)), 60)
        for _ in range(5)
    ]
    kept = [Kept(600, 700, None, None, 1)] if chance.random() < 0.5 else []
    first = chance.choice((0, 0, 500))
    given = sources(windows, *owned, history=history)

    plan = build_day(given, ON, seed, kept, first)

    assert plan == build_day(given, ON, seed, kept, first)
    spans = sorted(
        [(d.start_minute, d.end_minute) for d in plan.draws]
        + [(h.start_minute, h.end_minute) for h in plan.holes]
        + [(k.start_minute, k.end_minute) for k in kept]
    )
    assert (spans[0][0], spans[-1][1]) == (0, DAY_MINUTES)
    assert all(before[1] == after[0] for before, after in pairwise(spans))
    assert all(draw.start_minute >= first for draw in plan.draws)
    assert {(d.start_minute, d.end_minute) for d in plan.draws} <= {
        (w.start_minute, w.end_minute) for w in windows
    }
    check_rest(plan, windows, history)


def check_rest(plan: Plan, windows: Sequence[Window], history: Sequence[Scheduled]) -> None:
    """No airing comes sooner after or before another than its option allows."""
    by_start = {window.start_minute: window for window in windows}
    for index, draw in enumerate(plan.draws):
        chosen = next(
            o for o in by_start[draw.start_minute].options if o.programme_id == draw.programme.id
        )
        episode = draw.episode.episode.id
        near = [s for s in history if abs((s.on - ON).days) < chosen.rest_days]
        assert episode not in {s.episode_id for s in near}
        if chosen.rest_days:
            assert episode not in {d.episode.episode.id for d in plan.draws[:index]}


def test_the_order_of_options_does_not_matter() -> None:
    a, b = programme(1), programme(2)
    owned = ((a, episodes(a, 1, 2)), (b, episodes(b, 1, 2)))
    options = (option(a, 50, "random"), option(b, 50, "random"))

    plans = [build_day(sources(hourly(*o), *owned), ON, 7) for o in (options, options[::-1])]

    assert plans[0] == plans[1]
    assert plans[0] != build_day(sources(hourly(*options), *owned), ON, 8)


def test_in_order_continues_and_wraps() -> None:
    owner = programme(1)
    windows = hourly(option(owner))[:4]
    ready = episodes(owner, 1, 3, 4)

    def order(*history: Scheduled, kept: Sequence[Kept] = ()) -> list[int]:
        return numbers(build_day(sources(windows, (owner, ready), history=history), ON, 1, kept))

    assert order() == [1, 3, 4, 1]
    # The last one before the window counts, not the latest known; a deleted number has a next.
    assert order(aired(owner, 1, -7), aired(owner, 2, -1, 600), aired(owner, 4, 1)) == [3, 4, 1, 3]
    assert order(aired(owner, 4, -1)) == [1, 3, 4, 1]
    assert order(kept=[Kept(60, 120, owner.id, episode_id(owner, 4), 4)]) == [1, 1, 3]


def test_newest_is_the_highest_rested_number() -> None:
    owner = programme(1)
    windows = hourly(option(owner, pick="newest", rest=2))[:4]
    given = sources(windows, (owner, episodes(owner, 1, 2, 3)), history=[aired(owner, 2, 1)])

    plan = build_day(given, ON, 1)

    # 2 airs tomorrow; after 3 and 1 nothing is rested.
    assert numbers(plan) == [3, 1]
    assert plan.holes == (
        Hole(120, 180, "no_episode"),
        Hole(180, 240, "no_episode"),
        Hole(240, DAY_MINUTES, "uncovered"),
    )


@pytest.mark.parametrize(
    ("rest", "away", "airs"),
    [(0, 1, 1), (1, 1, 1), (2, 1, 0), (7, 6, 0), (7, 7, 1)],
)
def test_rest_days_count_dates_both_ways(rest: int, away: int, airs: int) -> None:
    owner = programme(1)
    windows = hourly(option(owner, rest=rest))[:1]
    for days in (-away, away):
        history = [aired(owner, 1, days)]
        plan = build_day(sources(windows, (owner, episodes(owner, 1)), history=history), ON, 1)
        assert len(plan.draws) == airs


def test_what_is_kept_stays_and_what_has_begun_is_missed() -> None:
    owner = programme(1)
    given = sources(hourly(option(owner))[:6], (owner, episodes(owner, 1, 2)))
    kept = [Kept(60, 120, owner.id, episode_id(owner, 2), 2), Kept(210, 270, None, None, 9)]

    plan = build_day(given, ON, 1, kept, editable_from=130)

    assert [(d.start_minute, d.episode.episode.number) for d in plan.draws] == [(300, 1)]
    assert plan.holes == (
        Hole(0, 60, "missed"),
        Hole(120, 180, "missed"),
        Hole(180, 210, "uncovered"),
        Hole(270, 300, "uncovered"),
        Hole(360, DAY_MINUTES, "uncovered"),
    )
