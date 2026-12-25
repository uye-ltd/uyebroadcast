import random
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from typing import assert_never, final
from uuid import UUID

from app.services.days import Hole, Scheduled, find_holes
from app.services.episodes import ReadyEpisode
from app.services.programmes import Programme
from app.services.windows import Option, Window


@final
@dataclass(frozen=True, slots=True)
class Sources:
    """What a day is built from."""

    windows: tuple[Window, ...]

    # Every programme of the windows.
    programmes: Mapping[UUID, Programme]

    # The ready episodes of each programme, by number.
    episodes: Mapping[UUID, Sequence[ReadyEpisode]]

    # The airings of these programmes on the channel, before and after the day.
    history: tuple[Scheduled, ...]


@final
@dataclass(frozen=True, slots=True)
class Kept:
    """An airing that stays in the day."""

    start_minute: int
    end_minute: int
    programme_id: UUID | None
    episode_id: UUID | None
    number: int


@final
@dataclass(frozen=True, slots=True)
class Draw:
    """An episode chosen for a window."""

    start_minute: int
    end_minute: int
    programme: Programme
    episode: ReadyEpisode


@final
@dataclass(frozen=True, slots=True)
class Plan:
    """What the rules give for a day."""

    draws: tuple[Draw, ...]
    holes: tuple[Hole, ...]


def _rested(
    option: Option,
    episodes: Sequence[ReadyEpisode],
    scheduled: Sequence[Scheduled],
    on: date,
) -> list[ReadyEpisode]:
    """Return the episodes that do not air within the rest days before or after the date."""
    busy = {s.episode_id for s in scheduled if abs((s.on - on).days) < option.rest_days}
    return [item for item in episodes if item.episode.id not in busy]


def _pick(
    option: Option,
    eligible: Sequence[ReadyEpisode],
    earlier: Sequence[Scheduled],
    source: random.Random,
) -> ReadyEpisode:
    match option.pick:
        case "random":
            return source.choice(eligible)
        case "newest":
            return eligible[-1]
        case "in_order":
            own = [s for s in earlier if s.programme_id == option.programme_id]
            if not own:
                return eligible[0]
            last = max(own, key=lambda s: (s.on, s.start_minute)).number
            return next((e for e in eligible if e.episode.number > last), eligible[0])
        case _:
            assert_never(option.pick)


def _draw(
    window: Window,
    sources: Sources,
    scheduled: Sequence[Scheduled],
    on: date,
    source: random.Random,
) -> Draw | None:
    """Draw a programme among those that have an episode to air, then its episode."""
    choices: list[tuple[Option, list[ReadyEpisode]]] = []

    # The order of the options must not change the outcome of a seed.
    for option in sorted(window.options, key=lambda option: option.programme_id):
        if sources.programmes[option.programme_id].archived_at is not None:
            continue
        ready = sources.episodes.get(option.programme_id, ())
        eligible = _rested(option, ready, scheduled, on)
        if eligible:
            choices.append((option, eligible))
    if not choices:
        return None

    weights = [option.weight for option, _ in choices]
    option, eligible = source.choices(choices, weights)[0]
    now = (on, window.start_minute)
    earlier = [s for s in scheduled if (s.on, s.start_minute) < now]
    episode = _pick(option, eligible, earlier, source)
    programme = sources.programmes[option.programme_id]
    return Draw(window.start_minute, window.end_minute, programme, episode)


def build_day(
    sources: Sources,
    on: date,
    seed: int,
    kept: Sequence[Kept] = (),
    editable_from: int = 0,
) -> Plan:
    """Fill the windows of a date around what is kept; equal arguments give an equal plan.

    A window that starts before `editable_from` is missed. A window that a kept airing touches is
    not used.
    """
    source = random.Random(seed)  # noqa: S311  # a programme schedule is no secret
    scheduled = [
        *sources.history,
        *(Scheduled(k.programme_id, k.episode_id, k.number, on, k.start_minute) for k in kept),
    ]
    draws: list[Draw] = []
    unfilled: list[Hole] = []
    for window in sorted(sources.windows, key=lambda window: window.start_minute):
        start, end = window.start_minute, window.end_minute
        if start < editable_from:
            unfilled.append(Hole(start, end, "missed"))
            continue
        if any(k.start_minute < end and start < k.end_minute for k in kept):
            continue
        draw = _draw(window, sources, scheduled, on, source)
        if draw is None:
            unfilled.append(Hole(start, end, "no_episode"))
            continue
        draws.append(draw)
        episode = draw.episode.episode
        scheduled.append(Scheduled(draw.programme.id, episode.id, episode.number, on, start))

    taken = [(k.start_minute, k.end_minute) for k in kept]
    taken += [(draw.start_minute, draw.end_minute) for draw in draws]
    return Plan(tuple(draws), find_holes(taken, unfilled, "uncovered"))
