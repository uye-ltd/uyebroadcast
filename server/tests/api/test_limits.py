from collections.abc import Iterator

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from app.main import MAX_BODY_BYTES


def test_large_bodies_are_refused(app: FastAPI, client: TestClient) -> None:
    @app.post("/body")
    async def body(request: Request) -> int:
        return len(await request.body())

    def chunks() -> Iterator[bytes]:
        yield b"x" * MAX_BODY_BYTES
        yield b"x"

    assert client.post("/body", content=b"x" * MAX_BODY_BYTES).json() == MAX_BODY_BYTES
    assert client.post("/body", content=b"x" * (MAX_BODY_BYTES + 1)).status_code == 413
    assert client.post("/body", content=chunks()).status_code == 413
