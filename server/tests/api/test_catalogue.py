from collections.abc import Iterator
from pathlib import Path
from typing import Any, cast

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.config import CatalogSettings, Settings
from app.main import create_app

CONTENT = bytes(range(256)) * 1000
BASE = "/api/v1/catalogue"
ENDPOINTS = [
    f"{BASE}/tracks",
    f"{BASE}/releases",
    f"{BASE}/releases/spotify/alb1",
    f"{BASE}/facets?kind=tag",
]


@pytest.fixture
def audio_dir(tmp_path: Path) -> Path:
    directory = tmp_path / "audio"
    directory.mkdir()
    (directory / "demo.mp3").write_bytes(CONTENT)
    return directory


@pytest.fixture
def config(settings: Settings, catalogue_settings: CatalogSettings, audio_dir: Path) -> Settings:
    update = {"catalog": catalogue_settings, "demo_audio_dir": audio_dir, "dev_user": "demo"}
    return settings.model_copy(update=update)


def signed_in(config: Settings) -> Iterator[TestClient]:
    with TestClient(create_app(config), base_url="http://localhost") as client:
        client.get("/auth/login", follow_redirects=False)
        yield client


@pytest.fixture
def api(config: Settings) -> Iterator[TestClient]:
    yield from signed_in(config)


@pytest.fixture
def down(config: Settings) -> Iterator[TestClient]:
    url = SecretStr("postgresql+asyncpg://reader:secret@127.0.0.1:1/uyecat")
    yield from signed_in(config.model_copy(update={"catalog": CatalogSettings(url=url)}))


def ids(api: TestClient, **params: object) -> list[int]:
    response = api.get(f"{BASE}/tracks", params=cast("Any", params))
    assert response.status_code == 200, response.text
    return [item["track_id"] for item in response.json()["items"]]


def walk(api: TestClient, path: str, **params: object) -> list[dict[str, Any]]:
    """Follow the cursors of a listing, one item per page."""
    items: list[dict[str, Any]] = []
    cursor = None
    while True:
        query = params | {"limit": 1} | ({"cursor": cursor} if cursor else {})
        page = api.get(f"{BASE}/{path}", params=cast("Any", query)).json()
        items += page["items"]
        cursor = page["next_cursor"]
        if cursor is None:
            return items


def test_tracks_without_a_query_are_newest_first(api: TestClient) -> None:
    assert ids(api) == [6, 5, 4, 3, 2, 1]
    assert [item["track_id"] for item in walk(api, "tracks")] == [6, 5, 4, 3, 2, 1]


def test_a_track_item(api: TestClient) -> None:
    item = api.get(f"{BASE}/tracks", params={"q": "archang"}).json()["items"][0]

    assert item == {
        "key": "spotify:trk1",
        "title": "Archangel",
        "artists": ["Burial"],
        "duration_ms": 240000,
        "isrc": "GBA000000001",
        "release_title": "Untrue",
        "year": 2007,
        "label": "Hyperdub",
        "cover_url": "https://img/untrue",
        "track_id": 1,
        "playable": True,
    }


@pytest.mark.parametrize(
    ("params", "expected"),
    [
        ({"tags": ["dubstep"]}, [2, 1]),
        ({"tags": ["ambient", "uk garage"]}, [4, 1]),
        ({"label_keys": ["melodiya", "hyperdub"]}, [3, 2, 1]),
        ({"year_from": 2000, "year_to": 2007}, [2, 1]),
        ({"duration_min_ms": 200000, "duration_max_ms": 234000}, [4, 2]),
        ({"q": "burial", "year_from": 2020}, [6]),
        ({"q": "!!!"}, []),
        ({"q": "   "}, [6, 5, 4, 3, 2, 1]),
    ],
)
def test_track_filters(api: TestClient, params: dict[str, Any], expected: list[int]) -> None:
    assert ids(api, **params) == expected


@pytest.mark.parametrize(("q", "expected"), [("КИН", {3}), ("груп кров", {3}), ("ноч", {4})])
def test_cyrillic_word_beginnings(api: TestClient, q: str, expected: set[int]) -> None:
    assert set(ids(api, q=q)) == expected


def test_ranked_pages_keep_the_order(api: TestClient) -> None:
    ranked = ids(api, q="burial")

    # A title match outranks artist matches; equal ranks go by key.
    assert ranked == [6, 1, 2]
    assert [item["track_id"] for item in walk(api, "tracks", q="burial")] == ranked


@pytest.mark.parametrize(
    "params",
    [
        {"limit": 0},
        {"limit": 101},
        {"q": "a\x00"},
        {"tags": "a\x00"},
        {"year_from": -1},
        {"cursor": "junk"},
    ],
)
def test_bad_parameters_are_refused(api: TestClient, params: dict[str, Any]) -> None:
    assert api.get(f"{BASE}/tracks", params=params).status_code == 422


def release_keys(api: TestClient, **params: object) -> list[str]:
    return [item["release_key"] for item in walk(api, "releases", **params)]


def test_releases_are_main_copies(api: TestClient) -> None:
    assert release_keys(api) == ["album:7", "alb1", "alb2"]
    assert release_keys(api, main_only=False) == ["album:7", "alb1", "alb1copy", "alb2"]


@pytest.mark.parametrize(
    ("params", "expected"),
    [
        ({"q": "untr"}, ["alb1"]),
        ({"q": "untr", "main_only": False}, ["alb1", "alb1copy"]),
        ({"q": "мелод"}, ["alb2"]),
        ({"year": 1988}, ["alb2"]),
        ({"label": "hyperdub"}, ["alb1"]),
    ],
)
def test_release_filters(api: TestClient, params: dict[str, Any], expected: list[str]) -> None:
    assert release_keys(api, **params) == expected


def test_releases_say_when_they_are_incomplete(api: TestClient) -> None:
    items = api.get(f"{BASE}/releases").json()["items"]

    assert {item["release_key"]: item["incomplete"] for item in items} == {
        "album:7": False,
        "alb1": False,
        "alb2": True,
    }


def test_a_release_lists_each_recording_once(api: TestClient) -> None:
    release = api.get(f"{BASE}/releases/spotify/alb1").json()

    assert release["title"] == "Untrue"
    assert [item["position"] for item in release["tracks"]] == [1, 2]
    assert [item["track"]["key"] for item in release["tracks"]] == ["spotify:trk1", "spotify:trk2"]
    assert all(item["track"]["playable"] for item in release["tracks"])


def test_a_bandcamp_release_key_has_a_colon(api: TestClient) -> None:
    release = api.get(f"{BASE}/releases/bandcamp/album:7").json()

    assert release["tracks"][0]["track"]["key"] == "bandcamp:track:9"


def test_an_unknown_release(api: TestClient) -> None:
    response = api.get(f"{BASE}/releases/spotify/none")

    assert response.status_code == 404
    assert response.json()["code"] == "release_not_found"
    assert api.get(f"{BASE}/releases/discogs/1").status_code == 422


@pytest.mark.parametrize(
    ("params", "expected"),
    [
        ({"kind": "tag"}, ["dubstep", "post-punk", "uk garage"]),
        ({"kind": "tag", "q": "gar"}, ["uk garage"]),
        ({"kind": "tag", "q": "%"}, []),
        ({"kind": "label", "q": "мел"}, ["melodiya"]),
    ],
)
def test_facets(api: TestClient, params: dict[str, str], expected: list[str]) -> None:
    items = api.get(f"{BASE}/facets", params=params).json()["items"]

    assert [item["key"] for item in items] == expected


@pytest.mark.parametrize("path", [*ENDPOINTS, "/api/v1/audio/spotify:trk1"])
def test_a_login_is_required(config: Settings, path: str) -> None:
    with TestClient(create_app(config), base_url="http://localhost") as client:
        assert client.get(path).status_code == 401


@pytest.mark.parametrize("path", ENDPOINTS)
def test_an_unreachable_catalogue_fails_only_its_endpoints(down: TestClient, path: str) -> None:
    response = down.get(path)

    assert response.status_code == 503
    assert response.headers["content-type"] == "application/problem+json"
    assert response.json()["code"] == "catalogue_unavailable"
    assert down.get("/api/v1/me").status_code == 200


def test_readiness_survives_a_catalogue_outage(down: TestClient) -> None:
    response = down.get("/ready")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "dependencies": {"database": "ok", "catalogue": "unavailable", "broker": "disabled"},
    }
    assert 'app_storage_available{backend="catalogue"} 0.0' in down.get("/metrics").text


def test_readiness_with_the_catalogue(api: TestClient) -> None:
    assert api.get("/ready").json()["dependencies"]["catalogue"] == "ok"


def test_audio_is_served_privately(api: TestClient) -> None:
    response = api.get("/api/v1/audio/spotify:trk1", headers={"Accept-Encoding": "gzip"})

    assert response.status_code == 200
    assert response.content == CONTENT
    assert response.headers["content-type"] == "audio/mpeg"
    assert response.headers["accept-ranges"] == "bytes"
    assert response.headers["cache-control"] == "private, max-age=3600"
    assert response.headers["x-accel-buffering"] == "no"
    assert "content-encoding" not in response.headers
    assert "content-disposition" not in response.headers


@pytest.mark.parametrize(
    ("header", "start", "end"),
    [("bytes=0-99", 0, 100), ("bytes=200000-", 200000, 256000), ("bytes=-10", 255990, 256000)],
)
def test_audio_ranges(api: TestClient, header: str, start: int, end: int) -> None:
    response = api.get("/api/v1/audio/spotify:trk1", headers={"Range": header})

    assert response.status_code == 206
    assert response.content == CONTENT[start:end]
    assert response.headers["content-range"] == f"bytes {start}-{end - 1}/{len(CONTENT)}"


def test_a_range_past_the_end(api: TestClient) -> None:
    response = api.get("/api/v1/audio/spotify:trk1", headers={"Range": "bytes=256000-"})

    assert response.status_code == 416
    assert response.headers["content-range"] == f"bytes */{len(CONTENT)}"


def test_audio_head(api: TestClient) -> None:
    response = api.head("/api/v1/audio/bandcamp:track:9")

    assert response.status_code == 200
    assert response.content == b""
    assert response.headers["content-length"] == str(len(CONTENT))


@pytest.mark.parametrize("key", ["..%2F..%2Fetc%2Fpasswd", "%2Fetc%2Fpasswd"])
def test_a_key_is_never_a_path(api: TestClient, key: str) -> None:
    assert api.get(f"/api/v1/audio/{key}").status_code == 404


def test_no_audio_without_files(api: TestClient, audio_dir: Path) -> None:
    (audio_dir / "demo.mp3").unlink()

    response = api.get("/api/v1/audio/spotify:trk1")

    assert response.status_code == 404
    assert response.json()["code"] == "audio_not_found"
    assert api.get(f"{BASE}/tracks").json()["items"][0]["playable"] is False
