from typing import Any
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from tests.api.conftest import API, MakeEpisode, MakeProgramme, call


def body(programme: dict[str, Any], **changes: object) -> dict[str, object]:
    fields = ("title", "slug", "description", "color", "cover_id", "duration_minutes")
    values = {name: programme[name] for name in (*fields, "start_mode", "version")}
    return values | changes


def test_slugs_are_derived_and_unique(editor: TestClient, make_programme: MakeProgramme) -> None:
    first = make_programme(title="  Ночной эфир! ", color="#AABBCC")
    second = make_programme(title="Ночной эфир!")

    assert (first["title"], first["slug"]) == ("Ночной эфир!", "nochnoy-efir")
    assert second["slug"] == "nochnoy-efir-2"
    assert first["color"] == "#aabbcc"
    assert (first["start_mode"], first["version"], first["next_episode_number"]) == ("soft", 1, 1)
    assert make_programme(title="!!!")["slug"] == "programme"

    taken = {"title": "x", "color": "#000000", "duration_minutes": 1, "slug": "nochnoy-efir"}
    assert call(editor, "POST", "/programmes", 409, json=taken)["code"] == "slug_taken"


@pytest.mark.parametrize(
    "change",
    [
        {"title": " "},
        {"title": "a\x00"},
        {"color": "red"},
        {"slug": "Bad Slug"},
        {"duration_minutes": 0},
        {"duration_minutes": 1441},
        {"start_mode": "later"},
    ],
)
def test_invalid_fields(editor: TestClient, change: dict[str, object]) -> None:
    fields = {"title": "x", "color": "#000000", "duration_minutes": 1} | change

    assert editor.post(f"{API}/programmes", json=fields).status_code == 422


def test_update_checks_the_version(editor: TestClient, make_programme: MakeProgramme) -> None:
    programme = make_programme()
    other = make_programme(title="Other")
    path = f"/programmes/{programme['id']}"

    updated = call(editor, "PUT", path, json=body(programme, title="Day", slug=None))
    assert (updated["title"], updated["slug"], updated["version"]) == ("Day", "night-shift", 2)
    assert call(editor, "PUT", path, 409, json=body(programme))["code"] == "stale_version"
    taken = body(updated, slug=other["slug"])
    assert call(editor, "PUT", path, 409, json=taken)["code"] == "slug_taken"
    renamed = call(editor, "PUT", path, json=body(updated, slug="day-shift"))
    assert renamed["slug"] == "day-shift"
    assert call(editor, "GET", path)["slug"] == "day-shift"


def test_archive_and_delete(editor: TestClient, make_programme: MakeProgramme) -> None:
    programme = make_programme()
    path = f"/programmes/{programme['id']}"

    archived = call(editor, "POST", f"{path}/archive")
    assert archived["archived_at"] is not None
    assert call(editor, "POST", f"{path}/archive")["version"] == archived["version"]
    assert call(editor, "GET", "/programmes?archived=true")["items"][0]["id"] == programme["id"]
    assert call(editor, "GET", "/programmes?archived=false")["items"] == []
    restored = call(editor, "POST", f"{path}/unarchive")
    assert restored["archived_at"] is None

    stale = call(editor, "DELETE", f"{path}?version=1", 409)
    assert stale["code"] == "stale_version"
    call(editor, "DELETE", f"{path}?version={restored['version']}", 204)
    assert call(editor, "GET", path, 404)["code"] == "programme_not_found"


def test_a_programme_with_episodes_is_kept(
    editor: TestClient,
    make_programme: MakeProgramme,
    make_episode: MakeEpisode,
) -> None:
    programme = make_programme()
    make_episode(programme)

    refused = call(editor, "DELETE", f"/programmes/{programme['id']}?version=1", 409)

    assert refused["code"] == "programme_has_episodes"


def test_pages_and_search(editor: TestClient, make_programme: MakeProgramme) -> None:
    for title in ("beta", "Alpha", "gamma", "100%"):
        make_programme(title=title)

    titles: list[str] = []
    cursor = ""
    while True:
        page = call(editor, "GET", f"/programmes?limit=3{cursor}")
        titles += [item["title"] for item in page["items"]]
        if page["next_cursor"] is None:
            break
        cursor = f"&cursor={page['next_cursor']}"

    assert titles == ["100%", "Alpha", "beta", "gamma"]
    assert [p["title"] for p in call(editor, "GET", "/programmes?q=AL")["items"]] == ["Alpha"]
    assert [p["title"] for p in call(editor, "GET", "/programmes?q=%25")["items"]] == ["100%"]
    assert call(editor, "GET", "/programmes?cursor=junk", 422)["code"] == "invalid_cursor"
    # A well-formed cursor whose values are not an ID.
    wrong = "WyJhIiwgImIiXQ=="
    assert call(editor, "GET", f"/programmes?cursor={wrong}", 422)["code"] == "invalid_cursor"


def test_a_new_duration_rechecks_ready_episodes(
    editor: TestClient,
    make_programme: MakeProgramme,
    make_episode: MakeEpisode,
) -> None:
    programme = make_programme(duration_minutes=5)
    episode = make_episode(programme, "spotify:trk1", "spotify:trk2")
    path = f"/episodes/{episode['id']}"
    ready = call(editor, "PUT", path, json={"version": 2, "number": 1, "status": "ready"})

    shorter = call(
        editor, "PUT", f"/programmes/{programme['id']}", json=body(programme, duration_minutes=12)
    )
    # 474 s still fit 12 minutes less 5.
    assert shorter["demoted_episodes"] == []
    longer = call(
        editor, "PUT", f"/programmes/{programme['id']}", json=body(shorter, duration_minutes=20)
    )

    assert longer["demoted_episodes"] == [1]
    after = call(editor, "GET", path)
    assert (after["status"], after["version"]) == ("draft", ready["version"] + 1)


def test_unknown_programme(editor: TestClient) -> None:
    missing = uuid4()

    assert call(editor, "POST", f"/programmes/{missing}/archive", 404)
    update = {"title": "x", "color": "#000000", "duration_minutes": 1, "version": 1}
    assert call(editor, "PUT", f"/programmes/{missing}", 404, json=update)
