import asyncio
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import replace
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from uuid import uuid4

import psycopg
import pytest
from sqlalchemy import text

from app import container
from app.config import Settings
from app.container import build_days, clean_unused_covers, measure_tomorrow
from app.core.metrics import TOMORROW_READY
from app.infra.db import Database
from app.infra.repositories import SqlStore
from app.services.channels import ChannelData, create_channel
from app.services.day_builder import Sources, build_day
from app.services.day_edits import delete_airing
from app.services.day_planning import DayEdit, DayExistsError, create_day, rebuild_day
from app.services.day_views import DayState, get_day
from app.services.days import Day
from app.services.episodes import Episode, EpisodeTrack, delete_episode
from app.services.errors import ConcurrentChangeError, StaleVersionError
from app.services.outbox import Message
from app.services.programmes import Programme
from app.services.windows import DayRules, Option, Window
from tests import postgres

NOW = datetime(2027, 1, 4, 9, tzinfo=UTC)
TODAY = NOW.date()
TOMORROW = TODAY + timedelta(days=1)
HOUR = 3_600_000


def clock() -> datetime:
    return NOW


@pytest.fixture
def stores(database: Database) -> Callable[[], SqlStore]:
    return lambda: SqlStore(database.sessions)


@pytest.fixture
async def show(stores: Callable[[], SqlStore]) -> Programme:
    """Two channels whose hours all draw from one programme with five ready episodes."""
    programme = Programme(uuid4(), "Show", "show", "", "#000000", None, 60, "soft")
    windows = tuple(
        Window(start, start + 60, (Option(programme.id, 100, "random", 0),))
        for start in range(0, 1440, 60)
    )
    for title in ("One", "Two"):
        await create_channel(stores(), ChannelData(title, None, "red", 0, (), 0))
    async with stores() as store:
        await store.programmes.add(programme)
        for number in range(1, 6):
            episode = Episode(uuid4(), programme.id, number, None, "", None, "ready", 1, "demo")
            await store.episodes.add(episode)
            track = EpisodeTrack("spotify:x", "T", ("A",), HOUR, None, None, None, None, None)
            await store.episodes.replace_tracks(episode.id, [track])
        for channel_id in (1, 2):
            for weekday in range(7):
                rules = DayRules(channel_id, weekday, None, 1, windows)
                await store.rules.save(rules, {programme.id: 60})
        await store.commit()
    return programme


def edit(day: Day) -> DayEdit:
    return DayEdit(day.channel_id, day.on, day.version, "demo", clock)


async def together(*calls: Awaitable[DayState]) -> tuple[list[DayState], list[BaseException]]:
    results = await asyncio.gather(*calls, return_exceptions=True)
    done = [result for result in results if isinstance(result, DayState)]
    return done, [result for result in results if isinstance(result, BaseException)]


def rows(url: str, statement: str) -> Sequence[tuple[Any, ...]]:
    with psycopg.connect(postgres.libpq_url(url)) as connection:
        return connection.execute(statement.encode()).fetchall()


async def execute(store: SqlStore, statement: str) -> None:
    async with store:
        await store._unit.session.execute(text(statement))
        await store.commit()


async def test_a_day_is_built_once(
    show: Programme,
    stores: Callable[[], SqlStore],
    database_url: str,
) -> None:
    done, failed = await together(
        *(create_day(stores(), clock, 1, TOMORROW, "demo") for _ in range(5))
    )

    assert len(done) == 1
    assert [type(error) for error in failed] == [DayExistsError] * 4
    assert rows(database_url, "SELECT count(*) FROM outbox WHERE routing_key = 'day.1'") == [(1,)]
    # The stored seed gives the same day again.
    day = done[0].day
    async with stores() as store:
        rules = await store.rules.days(1, None)
        ready = await store.episodes.ready([show.id])
    plan = build_day(Sources(rules[0].windows, {show.id: show}, ready, ()), TOMORROW, day.seed)
    assert [d.episode.episode.id for d in plan.draws] == [a.episode_id for a in day.airings]


async def test_one_of_two_edits_wins(
    show: Programme,
    stores: Callable[[], SqlStore],
    database_url: str,
) -> None:
    day = (await create_day(stores(), clock, 1, TOMORROW, "demo")).day

    done, failed = await together(
        *(delete_airing(stores(), edit(day), airing.id) for airing in day.airings[:3]),
        rebuild_day(stores(), edit(day), keep_manual=True),
    )

    assert [state.day.version for state in done] == [2]
    assert [type(error) for error in failed] == [StaleVersionError] * 3
    stored = (await get_day(stores(), 1, TOMORROW, clock)).day
    assert stored == replace(done[0].day, airings=stored.airings)
    assert stored.airings == done[0].day.airings
    assert rows(database_url, "SELECT version FROM days") == [(2,)]


async def test_a_rebuild_and_a_deleted_episode_do_not_deadlock(
    show: Programme,
    stores: Callable[[], SqlStore],
) -> None:
    day = (await create_day(stores(), clock, 1, TOMORROW, "demo")).day
    gone = day.airings[0].episode_id
    assert gone is not None

    results = await asyncio.gather(
        rebuild_day(stores(), edit(day), keep_manual=False),
        delete_episode(stores(), gone, 1),
    )

    assert results[0].day.status == "ready"
    stored = (await get_day(stores(), 1, TOMORROW, clock)).day
    assert gone not in {airing.episode_id for airing in stored.airings}
    assert len(stored.airings) == 24


async def test_the_job_builds_what_is_missing(
    show: Programme,
    database: Database,
    stores: Callable[[], SqlStore],
    database_url: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def broken(
        store: SqlStore,
        clock: Callable[[], datetime],
        channel_id: int,
        on: date,
        author: str,
    ) -> DayState:
        if channel_id == 1 and on == TODAY:
            raise RuntimeError("boom")
        return await create_day(store, clock, channel_id, on, author)

    days = "SELECT channel_id, on_date, version, updated_by FROM days ORDER BY 1, 2"
    with monkeypatch.context() as patch:
        patch.setattr(container, "create_day", broken)
        await build_days(database, time(10), clock)
        assert rows(database_url, days) == [(2, TODAY, 1, "uyecast")]
        await build_days(database, time(9), clock)
    assert [row[:2] for row in rows(database_url, days)] == [
        (1, TOMORROW),
        (2, TODAY),
        (2, TOMORROW),
    ]

    # Two applications that start together build one day each.
    await asyncio.gather(*(build_days(database, time(9), clock) for _ in range(2)))
    built = rows(database_url, days)
    assert [row[:2] for row in built] == [(n, on) for n in (1, 2) for on in (TODAY, TOMORROW)]
    assert {row[2] for row in built} == {1}
    sent = rows(database_url, "SELECT count(*) FROM outbox WHERE routing_key LIKE 'day.%'")
    assert sent == [(4,)]


async def test_the_metric_survives_a_failure(database: Database) -> None:
    async with SqlStore(database.sessions) as store:
        await store.channels.add(ChannelData("C", None, "red", 0, (), 0), "c")
        await store.commit()
    await measure_tomorrow(database, clock)
    assert TOMORROW_READY.labels(channel="c")._value.get() == 0
    TOMORROW_READY.labels(channel="c").set(1)
    await database.close()

    await measure_tomorrow(database, clock)

    assert TOMORROW_READY.labels(channel="c")._value.get() == 1


async def test_the_cover_of_an_airing_is_kept(
    show: Programme,
    database: Database,
    stores: Callable[[], SqlStore],
    database_url: str,
) -> None:
    await create_day(stores(), clock, 1, TOMORROW, "demo")
    used, unused = uuid4(), uuid4()
    async with database.engine.begin() as connection:
        for cover in (used, unused):
            await connection.execute(
                text("INSERT INTO covers VALUES (:id, 1, 1, '', '', '2020-01-01')"), {"id": cover}
            )
        await connection.execute(text("UPDATE airings SET cover_id = :id"), {"id": used})

    await clean_unused_covers(database, clock)

    assert rows(database_url, "SELECT id FROM covers") == [(used,)]


async def test_the_database_keeps_days_consistent(
    show: Programme,
    stores: Callable[[], SqlStore],
) -> None:
    await create_day(stores(), clock, 1, TOMORROW, "demo")

    for statement in (
        "UPDATE days SET status = 'incomplete'",
        "UPDATE days SET sent_version = NULL",
        "UPDATE days SET version = 2",
        "INSERT INTO days SELECT gen_random_uuid(), channel_id, on_date, status, version, seed,"
        " built_at, updated_at, updated_by, sent_version, build_holes FROM days",
        "UPDATE airings SET end_minute = end_minute + 1 WHERE start_minute = 0",
    ):
        with pytest.raises(ConcurrentChangeError):
            await execute(stores(), statement)


async def test_the_outbox_hands_out_each_message_once(stores: Callable[[], SqlStore]) -> None:
    async with stores() as store:
        for number in range(3):
            await store.outbox.add(Message(f"day.{number}", {"n": number}))
        await store.commit()

    async with stores() as first, stores() as second:
        mine = await first.outbox.pending(2)
        others = await second.outbox.pending(5)
        assert [item.message.payload["n"] for item in mine] == [0, 1]
        assert [item.message.routing_key for item in others] == ["day.2"]
        assert mine[0].message.exchange == "uyecast"
        await first.outbox.mark_published(mine[0].id, NOW)
        await first.outbox.mark_failed(mine[1].id, "refused")
        await first.commit()

    async with stores() as store:
        left = await store.outbox.pending(5)
    assert [(item.message.payload["n"], item.attempts) for item in left] == [(1, 1), (2, 0)]


async def test_days_are_built_at_startup(settings: Settings, database_url: str) -> None:
    schedule = settings.schedule.model_copy(update={"enabled": True})
    config = settings.model_copy(update={"schedule": schedule})
    built = "SELECT on_date FROM days ORDER BY on_date"

    async with container.open_container(config, clock) as opened:
        await create_channel(
            SqlStore(opened.database.sessions), ChannelData("C", None, "red", 0, (), 0)
        )
        async with asyncio.timeout(10):
            [job, _] = container.jobs(opened.database, time(9), opened.clock)
            await job.run()

    assert rows(database_url, built) == [(TODAY,), (TOMORROW,)]
