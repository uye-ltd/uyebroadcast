from collections.abc import Callable, Iterator
from datetime import UTC, datetime
from io import BytesIO
from typing import Any, cast

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.config import CatalogSettings, Settings
from app.main import create_app

type Json = dict[str, Any]
type MakeProgramme = Callable[..., Json]
type MakeEpisode = Callable[..., Json]

API = "/api/v1"


class FakeClock:
    """A clock that a test sets."""

    def __init__(self) -> None:
        # A Monday, before the daily build.
        self.now = datetime(2027, 1, 4, 8, tzinfo=UTC)

    def __call__(self) -> datetime:
        return self.now


@pytest.fixture
def clock() -> FakeClock:
    return FakeClock()


@pytest.fixture
def editor_settings(settings: Settings, catalogue_settings: CatalogSettings) -> Settings:
    return settings.model_copy(update={"catalog": catalogue_settings, "dev_user": "demo"})


@pytest.fixture
def editor(editor_settings: Settings, clock: FakeClock) -> Iterator[TestClient]:
    """A signed-in editor with the test catalogue."""
    with TestClient(create_app(editor_settings, clock), base_url="http://localhost") as client:
        client.get("/auth/login", follow_redirects=False)
        yield client


def picture(
    size: tuple[int, int] = (40, 30),
    kind: str = "PNG",
    mode: str = "RGB",
) -> bytes:
    buffer = BytesIO()
    Image.new(mode, size).save(buffer, kind)
    return buffer.getvalue()


def call(client: TestClient, method: str, path: str, status: int = 200, **kwargs: object) -> Any:  # noqa: ANN401  # decoded JSON
    response = client.request(method, f"{API}{path}", **cast("dict[str, Any]", kwargs))
    assert response.status_code == status, response.text
    return response.json() if response.content else None


@pytest.fixture
def make_programme(editor: TestClient) -> MakeProgramme:
    def make(**fields: object) -> Json:
        body = {"title": "Night Shift", "color": "#112233", "duration_minutes": 10} | fields
        created: Json = call(editor, "POST", "/programmes", 201, json=body)
        return created

    return make


@pytest.fixture
def make_episode(editor: TestClient) -> MakeEpisode:
    def make(programme: Json, *keys: str, **fields: object) -> Json:
        body = {"programme_id": programme["id"]} | fields
        episode: Json = call(editor, "POST", "/episodes", 201, json=body)
        if keys:
            tracks = {"version": episode["version"], "keys": list(keys)}
            episode = call(editor, "PUT", f"/episodes/{episode['id']}/tracks", json=tracks)
        return episode

    return make
