from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.config import CatalogSettings, Settings
from app.main import create_app
from tests.api.conftest import API, MakeEpisode, MakeProgramme, call


def test_numbers_are_suggested_and_unique(
    editor: TestClient,
    make_programme: MakeProgramme,
    make_episode: MakeEpisode,
) -> None:
    programme = make_programme()
    first = make_episode(programme, title="  ")
    fifth = make_episode(programme, number=5, title="Five", description="d")
    sixth = make_episode(programme)

    assert [e["number"] for e in (first, fifth, sixth)] == [1, 5, 6]
    assert first["title"] is None
    assert (first["status"], first["updated_by"], first["fit"]) == ("draft", "demo", "too_short")
    assert first["slot_ms"] == 600_000
    taken = {"programme_id": programme["id"], "number": 5}
    assert call(editor, "POST", "/episodes", 409, json=taken)["code"] == "episode_number_taken"
    path = f"/episodes/{first['id']}"
    renumber = {"version": 1, "number": 5, "status": "draft"}
    assert call(editor, "PUT", path, 409, json=renumber)["code"] == "episode_number_taken"
    moved = call(editor, "PUT", path, json=renumber | {"number": 2, "title": "Two"})
    assert (moved["number"], moved["title"], moved["version"]) == (2, "Two", 2)
    assert call(editor, "GET", f"/programmes/{programme['id']}")["next_episode_number"] == 7
    unknown = {"programme_id": str(uuid4())}
    assert call(editor, "POST", "/episodes", 404, json=unknown)["code"] == "programme_not_found"


def test_the_tracklist_is_a_snapshot(
    editor: TestClient,
    make_programme: MakeProgramme,
    make_episode: MakeEpisode,
) -> None:
    episode = make_episode(
        make_programme(),
        "spotify:trk1",
        "bandcamp:track:9",
        "spotify:trk1",
        "spotify:trk5",
    )

    assert [t["position"] for t in episode["tracks"]] == [1, 2, 3, 4]
    assert episode["tracks"][0] == {
        "position": 1,
        "key": "spotify:trk1",
        "title": "Archangel",
        "artists": ["Burial"],
        "duration_ms": 240000,
        "isrc": "GBA000000001",
        "release_title": "Untrue",
        "year": 2007,
        "label": "Hyperdub",
        "cover_url": "https://img/untrue",
        "playable": False,
    }
    # A track without a title shows its key.
    assert episode["tracks"][3]["title"] == "spotify:trk5"
    assert episode["total_ms"] == 680_000
    assert episode["fit"] == "ok"
    assert episode["without_duration_positions"] == [4]
    assert episode["repeats"] == [{"key": "spotify:trk1", "positions": [1, 3]}]
    assert episode["can_be_ready"] is False
    assert episode["demoted"] is False
    assert call(editor, "GET", f"/episodes/{episode['id']}")["tracks"] == episode["tracks"]

    path = f"/episodes/{episode['id']}/tracks"
    stale = {"version": 1, "keys": []}
    assert call(editor, "PUT", path, 409, json=stale)["code"] == "stale_version"
    keys = ["spotify:trk1", "spotify:none", "junk"]
    refused = call(editor, "PUT", path, 422, json={"version": 2, "keys": keys})
    assert refused["code"] == "unknown_tracks"
    assert refused["errors"] == [{"key": "spotify:none"}, {"key": "junk"}]
    long = {"version": 2, "keys": ["spotify:trk1"] * 1001}
    assert call(editor, "PUT", path, 422, json=long)["code"] == "tracklist_too_long"
    empty = call(editor, "PUT", path, json={"version": 2, "keys": []})
    assert (empty["tracks"], empty["version"]) == ([], 3)


@pytest.mark.parametrize(
    ("keys", "expected"),
    [
        (["spotify:trk1"], ("too_short", False)),
        (["spotify:trk1", "spotify:trk6"], ("short_with_noise", True)),
        (["spotify:trk1", "spotify:trk2", "spotify:trk3"], ("ok", True)),
        (["spotify:trk1", "spotify:trk2", "spotify:trk3", "spotify:trk5"], ("ok", False)),
    ],
)
def test_readiness(
    editor: TestClient,
    make_programme: MakeProgramme,
    make_episode: MakeEpisode,
    keys: list[str],
    expected: tuple[str, bool],
) -> None:
    fit, ready = expected
    episode = make_episode(make_programme(), *keys)
    change = {"version": 2, "number": 1, "status": "ready"}

    assert (episode["fit"], episode["can_be_ready"]) == (fit, ready)
    response = editor.put(f"{API}/episodes/{episode['id']}", json=change)

    assert response.status_code == (200 if ready else 409), response.text
    assert response.json().get("code") == (None if ready else "episode_not_ready")


def test_breaking_a_ready_episode_returns_it_to_draft(
    editor: TestClient,
    make_programme: MakeProgramme,
    make_episode: MakeEpisode,
) -> None:
    episode = make_episode(make_programme(), "spotify:trk1", "spotify:trk3")
    path = f"/episodes/{episode['id']}"
    call(editor, "PUT", path, json={"version": 2, "number": 1, "status": "ready"})

    kept = call(
        editor,
        "PUT",
        f"{path}/tracks",
        json={"version": 3, "keys": ["spotify:trk3", "spotify:trk1"]},
    )
    assert (kept["status"], kept["demoted"]) == ("ready", False)
    broken = call(editor, "PUT", f"{path}/tracks", json={"version": 4, "keys": ["spotify:trk1"]})

    assert (broken["status"], broken["demoted"], len(broken["tracks"])) == ("draft", True, 1)


def test_a_release_is_appended_with_a_warning(
    editor: TestClient,
    make_programme: MakeProgramme,
    make_episode: MakeEpisode,
) -> None:
    episode = make_episode(make_programme(), "spotify:trk6")
    path = f"/episodes/{episode['id']}/releases"
    release = {"version": 2, "source": "spotify", "release_key": "alb1"}

    added = call(editor, "POST", path, json=release)
    assert [t["key"] for t in added["tracks"]] == ["spotify:trk6", "spotify:trk1", "spotify:trk2"]
    assert added["incomplete_release"] is False
    assert call(editor, "POST", path, 409, json=release)["code"] == "stale_version"
    incomplete = call(editor, "POST", path, json=release | {"version": 3, "release_key": "alb2"})
    assert incomplete["incomplete_release"] is True
    unknown = release | {"version": 4, "release_key": "none"}
    assert call(editor, "POST", path, 404, json=unknown)["code"] == "release_not_found"


def test_stored_tracks_survive_a_catalogue_outage(
    editor: TestClient,
    editor_settings: Settings,
    make_programme: MakeProgramme,
    make_episode: MakeEpisode,
) -> None:
    episode = make_episode(make_programme(), "spotify:trk1", "spotify:trk2")
    url = SecretStr("postgresql+asyncpg://reader:secret@127.0.0.1:1/uyecat")
    down = editor_settings.model_copy(update={"catalog": CatalogSettings(url=url)})

    with TestClient(create_app(down), base_url="http://localhost") as client:
        client.get("/auth/login", follow_redirects=False)
        path = f"/episodes/{episode['id']}/tracks"
        reordered = {"version": 2, "keys": ["spotify:trk2", "spotify:trk1"]}
        assert call(client, "PUT", path, json=reordered)["tracks"][0]["title"] == "Near Dark"
        added = {"version": 3, "keys": ["spotify:trk3"]}
        assert call(client, "PUT", path, 503, json=added)["code"] == "catalogue_unavailable"


def test_list_filters_and_pages(
    editor: TestClient,
    make_programme: MakeProgramme,
    make_episode: MakeEpisode,
) -> None:
    night = make_programme()
    day = make_programme(title="Day")
    first = make_episode(night, "spotify:trk1", title="Rain")
    second = make_episode(night)
    third = make_episode(day, title="Sun")

    page = call(editor, "GET", "/episodes?limit=2")
    rest = call(editor, "GET", f"/episodes?limit=2&cursor={page['next_cursor']}")
    assert [e["id"] for e in page["items"] + rest["items"]] == [
        third["id"],
        second["id"],
        first["id"],
    ]
    assert rest["next_cursor"] is None
    item = rest["items"][0]
    assert (item["track_count"], item["total_ms"], item["fit"]) == (1, 240000, "too_short")

    def found(query: str) -> list[str]:
        return [e["id"] for e in call(editor, "GET", f"/episodes?{query}")["items"]]

    assert found(f"programme_id={night['id']}") == [second["id"], first["id"]]
    assert found("q=rai") == [first["id"]]
    assert found("q=da") == [third["id"]]
    assert found("status=ready") == []
    # A cursor of values that are not a time and an ID, and one without a time zone.
    for cursor in ("WyJhIiwgImIiXQ==", "WyIyMDI2LTAxLTAxIiwgIjAiXQ=="):
        assert call(editor, "GET", f"/episodes?cursor={cursor}", 422)
    naive = "WyIyMDI2LTAxLTAxVDAwOjAwOjAwIiwgIjAwMDAwMDAwLTAwMDAtMDAwMC0wMDAwLTAwMDAwMDAwMDAwMCJd"
    assert call(editor, "GET", f"/episodes?cursor={naive}", 422)["code"] == "invalid_cursor"


def test_usage_and_delete(
    editor: TestClient,
    make_programme: MakeProgramme,
    make_episode: MakeEpisode,
) -> None:
    programme = make_programme()
    first = make_episode(programme, "spotify:trk1", "spotify:trk2")
    second = make_episode(programme, "spotify:trk1", "spotify:trk1", "spotify:trk3")
    empty = make_episode(programme)

    usage = call(editor, "GET", f"/episodes/{first['id']}/usage")["items"]
    assert [(u["key"], [e["number"] for e in u["episodes"]]) for u in usage] == [
        ("spotify:trk1", [2])
    ]
    assert usage[0]["episodes"][0]["programme_title"] == "Night Shift"
    assert call(editor, "GET", f"/episodes/{empty['id']}/usage") == {"items": []}

    path = f"/episodes/{second['id']}"
    assert call(editor, "DELETE", f"{path}?version=1", 409)["code"] == "stale_version"
    call(editor, "DELETE", f"{path}?version=2", 204)
    assert call(editor, "GET", path, 404)["code"] == "episode_not_found"
    assert call(editor, "DELETE", f"{path}?version=2", 404)
    assert call(editor, "GET", f"{path}/usage", 404)


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/programmes"),
        ("GET", "/episodes"),
        ("GET", "/covers/00000000-0000-0000-0000-000000000000/image"),
        ("POST", "/programmes"),
    ],
)
def test_a_login_is_required(editor_settings: Settings, method: str, path: str) -> None:
    with TestClient(create_app(editor_settings), base_url="http://localhost") as client:
        assert client.request(method, f"{API}{path}").status_code == 401
