import asyncio
from collections.abc import Awaitable, Callable
from typing import Protocol, final

import structlog

from app.core.metrics import AIRED_CONSUMED
from app.infra.backoff import Backoff
from app.infra.wire import InvalidMessageError, parse_aired
from app.services.aired import Play

logger = structlog.get_logger()


class Delivery(Protocol):
    """A message taken from a queue and not yet acknowledged."""

    @property
    def body(self) -> bytes:
        """Return the raw message."""
        ...

    async def ack(self) -> None:
        """Remove the message from the queue."""
        ...

    async def reject(self, requeue: bool = False) -> None:
        """Refuse the message; without requeue it goes to the dead-letter queue."""
        ...

    async def nack(self, *, requeue: bool = True) -> None:
        """Return the message to the queue."""
        ...


@final
class Intake:
    """Record `aired` messages; acknowledge one only after its commit."""

    def __init__(
        self,
        record: Callable[[Play], Awaitable[bool]],
        *,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
    ) -> None:
        self._record = record
        self._sleep = sleep
        self._backoff = Backoff()

    async def handle(self, delivery: Delivery) -> None:
        """Store, reject, or give back one message."""
        try:
            play = parse_aired(delivery.body)
        except InvalidMessageError as error:
            logger.warning("aired_rejected", error=str(error))
            AIRED_CONSUMED.labels(result="rejected").inc()
            await delivery.reject(requeue=False)
            return

        try:
            added = await self._record(play)
        except Exception as error:  # noqa: BLE001  # a traceback could quote the message
            # Waiting before the message goes back keeps an outage from spinning.
            delay = self._backoff.next()
            logger.warning("aired_not_stored", error=type(error).__name__, retry_in=delay)
            AIRED_CONSUMED.labels(result="retried").inc()
            await self._sleep(delay)
            await delivery.nack(requeue=True)
            return

        self._backoff.reset()
        AIRED_CONSUMED.labels(result="stored" if added else "duplicate").inc()
        await delivery.ack()
