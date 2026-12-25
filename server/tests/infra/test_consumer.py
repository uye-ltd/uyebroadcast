import json
from pathlib import Path
from uuid import uuid4

from app.infra.consumer import Intake
from app.services.aired import Play

EXAMPLE = (Path(__file__).parents[3] / "docs/contracts/examples/aired.v1.json").read_bytes()


class FakeDelivery:
    """A delivery that records how it was settled."""

    def __init__(self, body: bytes = EXAMPLE) -> None:
        self.body = body
        self.settled: list[str] = []

    async def ack(self) -> None:
        self.settled.append("ack")

    async def reject(self, requeue: bool = False) -> None:
        self.settled.append(f"reject requeue={requeue}")

    async def nack(self, *, requeue: bool = True) -> None:
        self.settled.append(f"nack requeue={requeue}")


async def test_a_message_is_acknowledged_after_it_is_stored() -> None:
    delivery = FakeDelivery()
    seen: list[Play] = []

    async def record(play: Play) -> bool:
        assert len(delivery.settled) == len(seen)
        seen.append(play)
        return len(seen) == 1

    intake = Intake(record)
    await intake.handle(delivery)
    await intake.handle(delivery)

    assert delivery.settled == ["ack", "ack"]
    assert str(seen[0].id) == json.loads(EXAMPLE)["id"]


async def test_an_invalid_message_is_rejected_without_requeue() -> None:
    async def record(play: Play) -> bool:
        raise AssertionError

    delivery = FakeDelivery(json.dumps({"id": str(uuid4()), "password": "secret"}).encode())
    await Intake(record).handle(delivery)

    assert delivery.settled == ["reject requeue=False"]


async def test_a_lost_database_requeues_after_growing_waits() -> None:
    waits: list[float] = []
    down = [True, True, False, True]

    async def record(play: Play) -> bool:
        if down.pop(0):
            raise ConnectionError
        return True

    async def sleep(seconds: float) -> None:
        waits.append(seconds)

    intake, delivery = Intake(record, sleep=sleep), FakeDelivery()
    for _ in range(4):
        await intake.handle(delivery)

    assert waits == [0.5, 1.0, 0.5]
    assert delivery.settled == ["nack requeue=True"] * 2 + ["ack", "nack requeue=True"]
