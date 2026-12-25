import asyncio
import contextvars
import json
from collections.abc import Awaitable, Callable, Mapping
from typing import Final, final

import aio_pika
import structlog
from aio_pika.abc import (
    AbstractChannel,
    AbstractConnection,
    AbstractIncomingMessage,
)
from aio_pika.exceptions import PublishError as ReturnedError

from app.core.metrics import BROKER_CONNECTED
from app.infra.backoff import Backoff
from app.infra.consumer import Intake
from app.infra.relay import POLL_SECONDS, Relay
from app.services.aired import Play
from app.services.outbox import EXCHANGE, Message, OutboxUnit, PoisonMessageError, PublishError
from app.services.timing import Clock

# The topology of docs/contracts; uyeradio declares the same.
PEER_EXCHANGE: Final[str] = "uyeradio"
SCHEDULE_QUEUE: Final[str] = "uyeradio.schedule"
AIRED_QUEUE: Final[str] = "uyecast.aired"
BINDINGS: Final[Mapping[str, tuple[str, tuple[str, ...]]]] = {
    SCHEDULE_QUEUE: (EXCHANGE, ("day.*", "channels")),
    AIRED_QUEUE: (PEER_EXCHANGE, ("aired.*",)),
}

# The default `max_message_size` of RabbitMQ.
MAX_MESSAGE_BYTES: Final[int] = 16 * 1024 * 1024

PREFETCH: Final[int] = 20
CONNECT_TIMEOUT: Final[float] = 10.0
PUBLISH_TIMEOUT: Final[float] = 10.0
CLOSE_TIMEOUT: Final[float] = 5.0

logger = structlog.get_logger()


async def declare_topology(channel: AbstractChannel) -> None:
    """Declare the exchanges, the queues of both sides with their dead-letter queues, bindings."""
    for name in (EXCHANGE, PEER_EXCHANGE):
        await channel.declare_exchange(name, aio_pika.ExchangeType.TOPIC, durable=True)
    for name, (exchange, keys) in BINDINGS.items():
        await channel.declare_queue(f"{name}.dlq", durable=True)
        queue = await channel.declare_queue(
            name,
            durable=True,
            arguments={
                "x-dead-letter-exchange": "",
                "x-dead-letter-routing-key": f"{name}.dlq",
            },
        )
        for key in keys:
            await queue.bind(exchange, key)


def encode(message: Message) -> bytes:
    """Render a payload as JSON; raises `PoisonMessageError` when it cannot be sent at all."""
    try:
        body = json.dumps(message.payload, ensure_ascii=False, allow_nan=False).encode()
    except (TypeError, ValueError) as error:
        raise PoisonMessageError(f"not JSON: {type(error).__name__}") from error
    if len(body) > MAX_MESSAGE_BYTES:
        raise PoisonMessageError(f"{len(body)} bytes exceed the broker's message size")
    return body


@final
class ChannelPublisher:
    """Publish on a channel with confirms and returns; implements `Publisher`."""

    def __init__(self, channel: AbstractChannel) -> None:
        self._channel = channel

    async def publish(self, message: Message) -> None:
        """Publish one persistent, mandatory message and wait for its confirm."""
        body = encode(message)
        try:
            exchange = await self._channel.get_exchange(message.exchange, ensure=False)
            await exchange.publish(
                aio_pika.Message(
                    body,
                    content_type="application/json",
                    delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
                ),
                message.routing_key,
                mandatory=True,
                timeout=PUBLISH_TIMEOUT,
            )
        except ReturnedError as error:
            raise PublishError("returned: no queue takes the routing key") from error
        except aio_pika.exceptions.DeliveryError as error:
            raise PublishError("refused by the broker") from error
        except Exception as error:
            raise PublishError(f"not sent: {type(error).__name__}", broken=True) from error


@final
class RabbitBroker:
    """Keep a connection to the broker, publish the outbox, and record what has aired."""

    def __init__(  # noqa: PLR0913  # the composition root wires every collaborator
        self,
        url: str,
        units: Callable[[], OutboxUnit],
        record: Callable[[Play], Awaitable[bool]],
        *,
        clock: Clock,
        wake: asyncio.Event,
        poll: float = POLL_SECONDS,
    ) -> None:
        self._url = url
        self._units = units
        self._record = record
        self._clock = clock
        self._wake = wake
        self._poll = poll
        self._backoff = Backoff()
        self._task: asyncio.Task[None] | None = None
        self._connected = False

    @property
    def connected(self) -> bool:
        """Report whether messages can flow now."""
        return self._connected

    def start(self) -> None:
        """Connect in the background."""
        if self._task is not None:
            raise RuntimeError("The broker is already running")
        self._set_connected(connected=False)

        # A fresh context keeps request IDs out of the broker's logs.
        self._task = asyncio.create_task(self._run(), name="broker", context=contextvars.Context())

    async def aclose(self) -> None:
        """Stop publishing and consuming, and close the connection."""
        task, self._task = self._task, None
        if task is None:
            return
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)

    def _set_connected(self, *, connected: bool) -> None:
        self._connected = connected
        BROKER_CONNECTED.set(connected)

    async def _run(self) -> None:
        while True:
            try:
                await self._session()
                logger.warning("broker_connection_lost")
            except Exception as error:  # noqa: BLE001  # its traceback may carry the URL
                # The text of a connection error may carry the URL.
                logger.warning("broker_unavailable", error=type(error).__name__)
            finally:
                self._set_connected(connected=False)
            await asyncio.sleep(self._backoff.next())

    async def _session(self) -> None:
        connection = await aio_pika.connect(self._url, timeout=CONNECT_TIMEOUT)
        try:
            await self._serve(connection)
        finally:
            try:
                async with asyncio.timeout(CLOSE_TIMEOUT):
                    await connection.close()
            except Exception as error:  # noqa: BLE001  # its traceback may carry the URL
                logger.warning("broker_close_failed", error=type(error).__name__)

    async def _serve(self, connection: AbstractConnection) -> None:
        publishing = await connection.channel(publisher_confirms=True, on_return_raises=True)
        await declare_topology(publishing)

        consuming = await connection.channel()
        await consuming.set_qos(prefetch_count=PREFETCH)
        deliveries: asyncio.Queue[AbstractIncomingMessage] = asyncio.Queue()
        queue = await consuming.get_queue(AIRED_QUEUE)
        await queue.consume(deliveries.put)

        relay = Relay(
            self._units,
            ChannelPublisher(publishing),
            clock=self._clock,
            wake=self._wake,
            repair=lambda: declare_topology(publishing),
            poll=self._poll,
        )
        self._set_connected(connected=True)
        self._backoff.reset()
        logger.info("broker_connected")

        # Whatever ends first ends the session; unacknowledged messages come back.
        tasks = [
            asyncio.create_task(relay.run()),
            asyncio.create_task(self._consume(deliveries)),
        ]
        closed = [
            asyncio.ensure_future(part.closed()) for part in (connection, publishing, consuming)
        ]
        try:
            await asyncio.wait([*tasks, *closed], return_when=asyncio.FIRST_COMPLETED)
        finally:
            for part in (*tasks, *closed):
                part.cancel()
            await asyncio.gather(*tasks, *closed, return_exceptions=True)

    async def _consume(self, deliveries: asyncio.Queue[AbstractIncomingMessage]) -> None:
        intake = Intake(self._record)
        while True:
            await intake.handle(await deliveries.get())
