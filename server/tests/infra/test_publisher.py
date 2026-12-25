from typing import Any, cast

import aio_pika
import pytest
from aio_pika.abc import AbstractChannel

from app.infra.rabbitmq import ChannelPublisher, encode
from app.services.outbox import Message, PoisonMessageError, PublishError


class Refusing:
    """A channel whose exchange raises."""

    def __init__(self, error: Exception) -> None:
        self.error = error

    async def get_exchange(self, name: str, *, ensure: bool) -> Refusing:
        return self

    async def publish(self, *args: object, **kwargs: object) -> None:
        raise self.error


@pytest.mark.parametrize(
    ("error", "broken"),
    [
        (aio_pika.exceptions.DeliveryError(None, cast("Any", None)), False),
        (TimeoutError(), True),
        (ConnectionError(), True),
    ],
)
async def test_failures_are_told_apart(error: Exception, broken: bool) -> None:
    publisher = ChannelPublisher(cast("AbstractChannel", Refusing(error)))

    with pytest.raises(PublishError) as raised:
        await publisher.publish(Message("channels", {}))

    assert raised.value.broken is broken


@pytest.mark.parametrize(
    "payload",
    [{"n": float("nan")}, {"n": object()}, {"text": "x" * (16 * 1024 * 1024)}],
)
def test_a_payload_that_cannot_be_sent_is_poison(payload: dict[str, object]) -> None:
    with pytest.raises(PoisonMessageError):
        encode(Message("channels", payload))
