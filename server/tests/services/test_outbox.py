from collections.abc import Collection, Sequence
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from types import TracebackType
from typing import Self

from app.services.outbox import (
    Key,
    Message,
    PendingMessage,
    PoisonMessageError,
    PublishError,
    drain,
    outbox_age,
    purge_outbox,
)

NOW = datetime(2027, 1, 4, tzinfo=UTC)


class FakeOutbox:
    """An outbox in memory."""

    def __init__(self, *keys: str) -> None:
        self.waiting = [
            PendingMessage(number, Message(key, {"n": number}), NOW, 0)
            for number, key in enumerate(keys, 1)
        ]
        self.published: list[int] = []
        self.failed: list[int] = []
        self.aside: list[int] = []
        self.purged: datetime | None = None
        self.commits = 0

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        return None

    async def commit(self) -> None:
        self.commits += 1

    async def rollback(self) -> None:
        return None

    @property
    def outbox(self) -> Self:
        return self

    async def add(self, message: Message) -> None:
        raise NotImplementedError

    async def pending(self, limit: int, skip: Collection[Key] = ()) -> Sequence[PendingMessage]:
        heads: dict[str, PendingMessage] = {}
        for item in self.waiting:
            if (item.message.exchange, item.message.routing_key) not in skip:
                heads.setdefault(item.message.routing_key, item)
        return sorted(heads.values(), key=lambda item: item.id)[:limit]

    def _remove(self, message_id: int) -> None:
        self.waiting = [item for item in self.waiting if item.id != message_id]

    async def mark_published(self, message_id: int, at: datetime) -> None:
        self.published.append(message_id)
        self._remove(message_id)

    async def mark_failed(self, message_id: int, error: str) -> None:
        self.failed.append(message_id)
        self.waiting = [
            replace(item, attempts=item.attempts + 1) if item.id == message_id else item
            for item in self.waiting
        ]

    async def set_aside(self, message_id: int, error: str, at: datetime) -> None:
        self.aside.append(message_id)
        self._remove(message_id)

    async def oldest_age(self) -> float:
        return float(len(self.waiting))

    async def purge(self, before: datetime) -> int:
        self.purged = before
        return 3


class FakePublisher:
    """A broker port that fails the messages it is told to."""

    def __init__(self, failures: dict[int, Exception] | None = None) -> None:
        self.failures = failures or {}
        self.sent: list[int] = []

    async def publish(self, message: Message) -> None:
        number = message.payload["n"]
        if number in self.failures:
            raise self.failures[number]
        self.sent.append(number)


async def test_each_key_is_sent_in_order() -> None:
    outbox = FakeOutbox("day.1", "day.1", "day.2", "day.1")
    publisher = FakePublisher()

    drained = await drain(lambda: outbox, publisher, lambda: NOW)

    assert publisher.sent == [1, 3, 2, 4]
    assert (drained.published, drained.held_back) == (4, False)


async def test_a_failure_holds_back_only_its_key() -> None:
    outbox = FakeOutbox("day.1", "day.1", "day.2", "day.2")
    publisher = FakePublisher({1: PublishError("returned")})

    drained = await drain(lambda: outbox, publisher, lambda: NOW)

    assert publisher.sent == [3, 4]
    assert outbox.failed == [1]
    assert drained.held_back


async def test_a_lost_broker_ends_the_run() -> None:
    outbox = FakeOutbox("day.1", "day.2")
    publisher = FakePublisher({1: PublishError("gone", broken=True)})

    drained = await drain(lambda: outbox, publisher, lambda: NOW)

    assert publisher.sent == []
    assert outbox.failed == [1]
    assert drained.held_back


async def test_a_poison_message_is_set_aside_and_the_rest_goes_on() -> None:
    outbox = FakeOutbox("day.1", "day.1")
    publisher = FakePublisher({1: PoisonMessageError("too big")})

    drained = await drain(lambda: outbox, publisher, lambda: NOW)

    assert outbox.aside == [1]
    assert publisher.sent == [2]
    assert not drained.held_back
    assert drained.failures[0].poison


async def test_purge_and_age() -> None:
    outbox = FakeOutbox("day.1")

    assert await purge_outbox(outbox, NOW) == 3
    assert outbox.purged == NOW - timedelta(days=30)
    assert await outbox_age(outbox) == 1
