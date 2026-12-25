import asyncio
from collections.abc import Callable
from datetime import timedelta
from typing import Any

import pytest
from sqlalchemy import text

from app.container import measure_outbox, purge_published
from app.core.metrics import OUTBOX_OLDEST_AGE
from app.infra.db import Database
from app.infra.repositories import SqlStore
from app.infra.scheduler import utc_now
from app.services.errors import ConcurrentChangeError
from app.services.outbox import Message, outbox_age


@pytest.fixture
def stores(database: Database) -> Callable[[], SqlStore]:
    return lambda: SqlStore(database.sessions)


async def add(store: SqlStore, *keys: str) -> None:
    async with store:
        for number, key in enumerate(keys):
            await store.outbox.add(Message(key, {"n": number}))
        await store.commit()


async def run(store: SqlStore, statement: str) -> list[Any]:
    async with store:
        result = await store._unit.session.execute(text(statement))
        found = list(result.all()) if statement.startswith("SELECT") else []
        await store.commit()
    return found


async def test_only_a_commit_that_added_a_message_wakes(
    database: Database,
    stores: Callable[[], SqlStore],
) -> None:
    async with stores() as store:
        await store.outbox.add(Message("channels", {}))
        await store.rollback()
        await store.commit()
    async with stores() as store:
        await store.commit()
    assert not database.outbox_added.is_set()

    await add(stores(), "channels")

    assert database.outbox_added.is_set()


async def test_one_unit_at_a_time_gets_the_head_of_each_key(
    stores: Callable[[], SqlStore],
) -> None:
    await add(stores(), "day.1", "day.1", "day.2")

    async with stores() as first, stores() as second:
        mine = await first.outbox.pending(5)
        assert await second.outbox.pending(5) == []
        assert [item.message.payload["n"] for item in mine] == [0, 2]
        assert [
            item.message.payload["n"]
            for item in await first.outbox.pending(5, {("uyecast", "day.1")})
        ] == [2]
        await first.outbox.set_aside(mine[0].id, "poison", utc_now())
        await first.commit()

    async with stores() as store:
        assert [item.message.payload["n"] for item in await store.outbox.pending(5)] == [1, 2]


async def test_the_age_of_the_oldest_pending_message(
    database: Database,
    stores: Callable[[], SqlStore],
) -> None:
    assert await outbox_age(stores()) == 0
    await add(stores(), "channels")
    await run(stores(), "UPDATE outbox SET created_at = now() - interval '1 hour'")

    await measure_outbox(database)
    assert OUTBOX_OLDEST_AGE._value.get() >= 3600

    await database.close()
    await measure_outbox(database)
    assert OUTBOX_OLDEST_AGE._value.get() >= 3600


async def test_old_published_messages_are_deleted(
    database: Database,
    stores: Callable[[], SqlStore],
) -> None:
    await add(stores(), "day.1", "day.2", "day.3")
    await run(
        stores(),
        "UPDATE outbox SET published_at = now() - CASE routing_key"
        " WHEN 'day.1' THEN interval '31 days' ELSE interval '29 days' END"
        " WHERE routing_key <> 'day.3'",
    )

    await purge_published(database, lambda: utc_now() + timedelta())

    left = await run(stores(), "SELECT routing_key FROM outbox ORDER BY id")
    assert [row[0] for row in left] == ["day.2", "day.3"]


async def test_a_deadlock_is_a_concurrent_change(stores: Callable[[], SqlStore]) -> None:
    await add(stores(), "day.1", "day.2")
    both_hold = asyncio.Barrier(2)

    async def cross(first: str, then: str) -> None:
        async with stores() as store:
            session = store._unit.session
            lock = text("SELECT id FROM outbox WHERE routing_key = :key FOR UPDATE")
            await session.execute(lock, {"key": first})
            await both_hold.wait()
            await session.execute(lock, {"key": then})
            await store.commit()

    results = await asyncio.gather(
        cross("day.1", "day.2"),
        cross("day.2", "day.1"),
        return_exceptions=True,
    )

    assert sorted(type(result).__name__ for result in results) == [
        ConcurrentChangeError.__name__,
        "NoneType",
    ]


async def test_a_serialization_failure_at_commit_is_a_concurrent_change(
    stores: Callable[[], SqlStore],
) -> None:
    await add(stores(), "day.1", "day.2")
    both_read = asyncio.Barrier(2)

    async def write(key: str) -> None:
        async with stores() as store:
            session = store._unit.session
            await session.execute(text("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE"))
            await session.execute(text("SELECT sum(attempts) FROM outbox"))
            await both_read.wait()
            await session.execute(
                text("UPDATE outbox SET attempts = 1 WHERE routing_key = :key"),
                {"key": key},
            )
            await store.commit()

    results = await asyncio.gather(write("day.1"), write("day.2"), return_exceptions=True)

    assert ConcurrentChangeError in [type(result) for result in results]


async def test_other_database_errors_are_left_alone(stores: Callable[[], SqlStore]) -> None:
    with pytest.raises(Exception, match="division by zero"):
        await run(stores(), "SELECT 1 / 0")
