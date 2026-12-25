import asyncio
import json
from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from functools import partial
from pathlib import Path
from typing import Any
from uuid import uuid4

import aio_pika
import psycopg
import pytest

from app.core.metrics import AIRED_CONSUMED
from app.infra.db import Database
from app.infra.rabbitmq import RabbitBroker, declare_topology
from app.infra.repositories import SqlStore
from app.services.aired import record_play
from app.services.outbox import Message
from tests import postgres, rabbit

# One worker owns the broker, so its tests never run side by side.
pytestmark = [pytest.mark.xdist_group("rabbitmq"), pytest.mark.timeout(240)]

ROOT = Path(__file__).parents[3]
NOW = datetime(2027, 1, 4, tzinfo=UTC)


@pytest.fixture(scope="session")
def rabbit_server() -> Iterator[rabbit.Rabbit]:
    with rabbit.server() as server:
        yield server


@pytest.fixture
async def broker_url(rabbit_server: rabbit.Rabbit) -> str:
    await rabbit.wipe(rabbit_server.url)
    return rabbit_server.url


@asynccontextmanager
async def running(url: str, database: Database) -> AsyncIterator[RabbitBroker]:
    broker = RabbitBroker(
        url,
        partial(SqlStore, database.sessions),
        lambda play: record_play(SqlStore(database.sessions), play),
        clock=lambda: NOW,
        wake=database.outbox_added,
        poll=0.5,
    )
    broker.start()
    try:
        await rabbit.until(lambda: broker.connected)
        yield broker
    finally:
        await broker.aclose()


async def add(database: Database, *versions: int, key: str = "day.1") -> None:
    async with SqlStore(database.sessions) as store:
        for version in versions:
            await store.outbox.add(Message(key, {"version": version}))
        await store.commit()


def rows(url: str, statement: str) -> list[tuple[Any, ...]]:
    with psycopg.connect(postgres.libpq_url(url)) as connection:
        return connection.execute(statement.encode()).fetchall()


def unpublished(url: str) -> int:
    return int(rows(url, "SELECT count(*) FROM outbox WHERE published_at IS NULL")[0][0])


async def take(url: str, name: str, count: int) -> list[aio_pika.abc.AbstractIncomingMessage]:
    taken: list[aio_pika.abc.AbstractIncomingMessage] = []
    async with await aio_pika.connect(url) as connection:
        channel = await connection.channel()
        queue = await channel.get_queue(name)
        async with asyncio.timeout(30):
            while len(taken) < count:
                if message := await queue.get(fail=False, no_ack=True):
                    taken.append(message)
                else:
                    await asyncio.sleep(0.05)
        assert await queue.get(fail=False) is None
    return taken


async def aired(url: str, *bodies: bytes) -> None:
    async with await aio_pika.connect(url) as connection:
        channel = await connection.channel()
        exchange = await channel.get_exchange("uyeradio")
        for body in bodies:
            await exchange.publish(aio_pika.Message(body), "aired.1")


def play(**changes: object) -> bytes:
    body = json.loads((ROOT / "docs/contracts/examples/aired.v1.json").read_text())
    return json.dumps(body | changes).encode()


def test_the_tests_use_the_image_of_compose() -> None:
    assert f"image: {rabbit.IMAGE}\n" in (ROOT / "compose.yaml").read_text()


async def test_messages_are_published_in_order_with_confirms(
    broker_url: str,
    database: Database,
    database_url: str,
) -> None:
    await add(database, 1, 2)
    async with running(broker_url, database):
        await add(database, 3)
        await rabbit.until(lambda: unpublished(database_url) == 0)

        received = await take(broker_url, "uyeradio.schedule", 3)

    assert [json.loads(m.body)["version"] for m in received] == [1, 2, 3]
    assert {m.routing_key for m in received} == {"day.1"}
    assert {m.content_type for m in received} == {"application/json"}
    assert {m.delivery_mode for m in received} == {aio_pika.DeliveryMode.PERSISTENT}
    assert rows(database_url, "SELECT DISTINCT attempts, last_error FROM outbox") == [(1, None)]


async def test_an_unroutable_message_stays_until_the_topology_is_back(
    broker_url: str,
    database: Database,
    database_url: str,
) -> None:
    async with running(broker_url, database):
        async with await aio_pika.connect(broker_url) as connection:
            await (await connection.channel()).queue_delete("uyeradio.schedule")

        await add(database, 1, 2)
        await rabbit.until(lambda: unpublished(database_url) == 0)

        received = await take(broker_url, "uyeradio.schedule", 2)

    assert [json.loads(m.body)["version"] for m in received] == [1, 2]
    [(attempts,)] = rows(database_url, "SELECT max(attempts) FROM outbox")
    assert attempts > 1


async def test_messages_survive_a_broker_restart_in_order(
    broker_url: str,
    rabbit_server: rabbit.Rabbit,
    database: Database,
    database_url: str,
) -> None:
    async with running(broker_url, database) as broker:
        await add(database, 1)
        await rabbit.until(lambda: unpublished(database_url) == 0)

        await asyncio.to_thread(rabbit_server.control, "stop_app")
        try:
            await rabbit.until(lambda: not broker.connected)
            await add(database, 2, 3)
            assert unpublished(database_url) == 2
        finally:
            await asyncio.to_thread(rabbit_server.control, "start_app")

        await rabbit.until(lambda: unpublished(database_url) == 0, 90)
        received = await take(broker_url, "uyeradio.schedule", 3)

        # Consuming resumes too.
        await aired(broker_url, play())
        await rabbit.until(lambda: rows(database_url, "SELECT 1 FROM aired_tracks"))

    assert [json.loads(m.body)["version"] for m in received] == [1, 2, 3]


async def test_aired_is_recorded_once_and_invalid_messages_are_dead_lettered(
    broker_url: str,
    database: Database,
    database_url: str,
) -> None:
    duplicates = AIRED_CONSUMED.labels(result="duplicate")
    before = duplicates._value.get()
    identifier = str(uuid4())

    async with running(broker_url, database):
        body = play(id=identifier)
        await aired(broker_url, body, body, b"not json", play(extra=1))
        await rabbit.until(lambda: duplicates._value.get() == before + 1)
        dead = await take(broker_url, "uyecast.aired.dlq", 2)

    assert [m.body for m in dead] == [b"not json", play(extra=1)]
    assert rows(database_url, "SELECT id::text FROM aired_tracks") == [(identifier,)]
    await take(broker_url, "uyecast.aired", 0)


async def test_declaring_the_topology_twice_changes_nothing(broker_url: str) -> None:
    async with await aio_pika.connect(broker_url) as connection:
        channel = await connection.channel()
        await declare_topology(channel)
        await declare_topology(channel)
