from collections.abc import Callable, Collection, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any, Final, Protocol, final

from app.services.timing import Clock
from app.services.unit_of_work import UnitOfWork

# The exchange uyecast publishes to; see docs/contracts.
EXCHANGE: Final[str] = "uyecast"
SCHEMA_VERSION: Final[int] = 1

# How long a published message is kept.
RETENTION: Final[timedelta] = timedelta(days=30)
DRAIN_LIMIT: Final[int] = 100

# The exchange and the routing key: messages of one key are published in order.
type Key = tuple[str, str]


@final
@dataclass(frozen=True, slots=True)
class Message:
    """A message to uyeradio."""

    routing_key: str
    payload: Mapping[str, Any]
    exchange: str = EXCHANGE


@final
@dataclass(frozen=True, slots=True)
class PendingMessage:
    """A stored message that the broker has not confirmed."""

    id: int
    message: Message
    created_at: datetime
    attempts: int


class PublishError(Exception):
    """A message was not confirmed and stays pending; `broken` when no other one can be sent."""

    def __init__(self, reason: str, *, broken: bool = False) -> None:
        super().__init__(reason)
        self.broken = broken


@final
class PoisonMessageError(Exception):
    """The message itself can never be published."""


class Publisher(Protocol):
    """Hand messages to the broker."""

    async def publish(self, message: Message) -> None:
        """Return once the broker has confirmed and routed the message.

        Raises `PublishError` or `PoisonMessageError`.
        """
        ...


class OutboxRepository(Protocol):
    """Store messages in the transaction of the change they report."""

    async def add(self, message: Message) -> None:
        """Stage a message."""
        ...

    async def pending(self, limit: int, skip: Collection[Key] = ()) -> Sequence[PendingMessage]:
        """Return the oldest pending message of each key, the oldest first.

        The unit that gets messages is the only one until it ends; the others get none.
        """
        ...

    async def mark_published(self, message_id: int, at: datetime) -> None:
        """Record that the broker confirmed a message."""
        ...

    async def mark_failed(self, message_id: int, error: str) -> None:
        """Record a failed attempt; the message stays pending."""
        ...

    async def set_aside(self, message_id: int, error: str, at: datetime) -> None:
        """Stop trying to publish a message, keeping it."""
        ...

    async def oldest_age(self) -> float:
        """Return the age in seconds of the oldest pending message, 0 when there is none."""
        ...

    async def purge(self, before: datetime) -> int:
        """Delete the messages published before a time."""
        ...


class OutboxUnit(UnitOfWork, Protocol):
    """A unit of work over the outbox."""

    @property
    def outbox(self) -> OutboxRepository:
        """Return the outbox of this unit."""
        ...


@final
@dataclass(frozen=True, slots=True)
class Failure:
    """A message that was not published; `poison` when it was set aside."""

    message_id: int
    routing_key: str
    error: str
    poison: bool


@final
@dataclass(frozen=True, slots=True)
class Drained:
    """What one run over the outbox did."""

    published: int
    failures: tuple[Failure, ...]

    @property
    def held_back(self) -> bool:
        """Report whether a message waits for another attempt."""
        return any(not failure.poison for failure in self.failures)


async def drain(
    units: Callable[[], OutboxUnit],
    publisher: Publisher,
    clock: Clock,
    limit: int = DRAIN_LIMIT,
) -> Drained:
    """Publish the pending messages in order until none is left that can be sent now.

    A key whose message fails is left alone for the rest of the run, so nothing overtakes it.
    """
    published = 0
    failures: list[Failure] = []
    held: set[Key] = set()
    broken = False

    while not broken:
        async with units() as unit:
            batch = await unit.outbox.pending(limit, held)
            if not batch:
                break
            for item in batch:
                key = (item.message.exchange, item.message.routing_key)
                try:
                    await publisher.publish(item.message)
                except PoisonMessageError as error:
                    await unit.outbox.set_aside(item.id, str(error), clock())
                    failures.append(Failure(item.id, key[1], str(error), poison=True))
                except PublishError as error:
                    await unit.outbox.mark_failed(item.id, str(error))
                    failures.append(Failure(item.id, key[1], str(error), poison=False))
                    held.add(key)
                    broken = error.broken
                    if broken:
                        break
                else:
                    await unit.outbox.mark_published(item.id, clock())
                    published += 1
            await unit.commit()

    return Drained(published, tuple(failures))


async def purge_outbox(unit: OutboxUnit, now: datetime) -> int:
    """Delete the messages published longer ago than the retention."""
    async with unit:
        deleted = await unit.outbox.purge(now - RETENTION)
        await unit.commit()
    return deleted


async def outbox_age(unit: OutboxUnit) -> float:
    """Return how long the oldest pending message has waited, in seconds."""
    async with unit:
        return await unit.outbox.oldest_age()
