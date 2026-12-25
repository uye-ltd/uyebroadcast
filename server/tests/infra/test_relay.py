import asyncio
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime

from app.infra.relay import Relay
from app.services.outbox import PublishError
from tests.rabbit import until
from tests.services.test_outbox import FakeOutbox, FakePublisher

NOW = datetime(2027, 1, 4, tzinfo=UTC)


def relay(  # noqa: PLR0913  # one keyword for each thing a test replaces
    outbox: FakeOutbox,
    publisher: FakePublisher,
    wake: asyncio.Event,
    *,
    sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
    repair: Callable[[], Awaitable[None]] | None = None,
    poll: float = 60,
) -> Relay:
    async def nothing() -> None:
        return None

    return Relay(
        lambda: outbox,
        publisher,
        clock=lambda: NOW,
        wake=wake,
        sleep=sleep,
        poll=poll,
        repair=repair or nothing,
    )


async def stop(task: asyncio.Task[None]) -> None:
    task.cancel()
    await asyncio.gather(task, return_exceptions=True)


async def test_it_wakes_for_a_new_message_and_polls() -> None:
    outbox = FakeOutbox("day.1")
    publisher = FakePublisher()
    wake = asyncio.Event()
    task = asyncio.create_task(relay(outbox, publisher, wake).run())
    await until(lambda: publisher.sent == [1], 5)

    outbox.waiting = FakeOutbox("a", "day.1").waiting[1:]
    wake.set()
    await until(lambda: publisher.sent == [1, 2], 5)
    await stop(task)

    outbox = FakeOutbox()
    task = asyncio.create_task(relay(outbox, publisher, wake, poll=0.01).run())
    outbox.waiting = FakeOutbox("a", "b", "day.1").waiting[2:]
    await until(lambda: publisher.sent == [1, 2, 3], 5)
    await stop(task)


async def test_it_backs_off_and_repairs_while_publishing_fails() -> None:
    outbox = FakeOutbox("day.1")
    publisher = FakePublisher({1: PublishError("returned")})
    waits: list[float] = []
    repairs: list[int] = []

    async def sleep(seconds: float) -> None:
        waits.append(seconds)
        if len(waits) == 3:
            publisher.failures.clear()

    async def repair() -> None:
        repairs.append(1)
        if len(repairs) == 2:
            raise RuntimeError("cannot declare")

    task = asyncio.create_task(
        relay(outbox, publisher, asyncio.Event(), sleep=sleep, repair=repair).run()
    )
    await until(lambda: publisher.sent == [1], 5)
    await stop(task)

    assert waits == [0.5, 1.0, 2.0]
    assert len(repairs) == 3
