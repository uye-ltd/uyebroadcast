import asyncio
import contextlib
from collections.abc import Awaitable, Callable
from typing import Final, final

import structlog

from app.core.metrics import OUTBOX_FAILED, OUTBOX_PUBLISHED
from app.infra.backoff import Backoff
from app.services.outbox import Drained, OutboxUnit, Publisher, drain
from app.services.timing import Clock

# How often to look for messages that other instances added.
POLL_SECONDS: Final[float] = 5.0

logger = structlog.get_logger()


async def _nothing() -> None:
    return None


@final
class Relay:
    """Publish the outbox: at once when woken, and now and then."""

    def __init__(  # noqa: PLR0913  # collaborators and timing that tests replace
        self,
        units: Callable[[], OutboxUnit],
        publisher: Publisher,
        *,
        clock: Clock,
        wake: asyncio.Event,
        repair: Callable[[], Awaitable[None]] = _nothing,
        poll: float = POLL_SECONDS,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
    ) -> None:
        self._units = units
        self._publisher = publisher
        self._clock = clock
        self._wake = wake
        self._repair = repair
        self._poll = poll
        self._sleep = sleep
        self._backoff = Backoff()

    async def run(self) -> None:
        """Drain until cancelled; back off while messages cannot be sent."""
        while True:
            self._wake.clear()
            if await self._round():
                self._backoff.reset()
                with contextlib.suppress(TimeoutError):
                    async with asyncio.timeout(self._poll):
                        await self._wake.wait()
            else:
                await self._sleep(self._backoff.next())

    async def _round(self) -> bool:
        try:
            drained = await drain(self._units, self._publisher, self._clock)
            self._report(drained)
            if drained.held_back:
                await self._repair()
        except Exception as error:  # noqa: BLE001  # a traceback could quote payloads
            logger.warning("outbox_run_failed", error=type(error).__name__)
            return False
        return not drained.held_back

    def _report(self, drained: Drained) -> None:
        OUTBOX_PUBLISHED.inc(drained.published)
        for failure in drained.failures:
            OUTBOX_FAILED.labels(reason="poison" if failure.poison else "broker").inc()
            log = logger.error if failure.poison else logger.warning
            log(
                "outbox_message_set_aside" if failure.poison else "outbox_publish_failed",
                message_id=failure.message_id,
                routing_key=failure.routing_key,
                error=failure.error,
            )
