from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Final, Protocol, final

# The exchange uyecast publishes to; see docs/contracts.
EXCHANGE: Final[str] = "uyecast"
SCHEMA_VERSION: Final[int] = 1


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


class OutboxRepository(Protocol):
    """Store messages in the transaction of the change they report."""

    async def add(self, message: Message) -> None:
        """Stage a message."""
        ...

    async def pending(self, limit: int) -> Sequence[PendingMessage]:
        """Lock and return the oldest unpublished messages that no other unit holds."""
        ...

    async def mark_published(self, message_id: int, at: datetime) -> None:
        """Record that the broker confirmed a message."""
        ...

    async def mark_failed(self, message_id: int, error: str) -> None:
        """Record a failed attempt; the message stays pending."""
        ...
