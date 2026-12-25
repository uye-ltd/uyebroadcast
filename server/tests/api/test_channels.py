import json
from pathlib import Path
from typing import Final

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from tests.api.conftest import API, Json, call

SCHEMA: Final[Path] = Path(__file__).parents[3] / "docs" / "contracts" / "channels.v1.schema.json"


def make(editor: TestClient, **fields: object) -> Json:
    body = {"title": "Yurets", "color": "red"} | fields
    created: Json = call(editor, "POST", "/channels", 201, json=body)
    return created


def test_ids_grow_and_slugs_are_unique(editor: TestClient) -> None:
    first = make(editor, tags=["best of"], crossfade_seconds=10)
    second = make(editor, sort_order=-1)

    assert (first["id"], first["slug"], first["crossfade"]) == (1, "yurets", True)
    assert (second["id"], second["slug"], second["crossfade"]) == (2, "yurets-2", False)
    # Every field of the channel list message is here.
    required = json.loads(SCHEMA.read_text())["properties"]["channels"]["items"]["required"]
    assert set(required) <= set(first)
    assert [c["id"] for c in call(editor, "GET", "/channels")["items"]] == [2, 1]
    taken = {"title": "x", "color": "red", "slug": "yurets"}
    assert call(editor, "POST", "/channels", 409, json=taken)["code"] == "slug_taken"
    assert call(editor, "GET", "/channels/9", 404)["code"] == "channel_not_found"
    assert editor.post(f"{API}/channels", json=taken | {"color": "green"}).status_code == 422
    assert editor.post(f"{API}/channels", json=taken | {"tags": [" "]}).status_code == 422


def test_update_and_archive(editor: TestClient) -> None:
    first = make(editor)
    second = make(editor, title="Two")
    body = {"title": "New", "color": "blue", "version": 1}

    updated = call(editor, "PUT", "/channels/1", json=body)
    assert (updated["title"], updated["slug"], updated["version"]) == ("New", "yurets", 2)
    assert call(editor, "PUT", "/channels/1", 409, json=body)["code"] == "stale_version"
    renamed = call(editor, "PUT", "/channels/1", json=body | {"version": 2, "slug": "new"})
    assert renamed["slug"] == "new"
    taken = body | {"version": 3, "slug": second["slug"]}
    assert call(editor, "PUT", "/channels/1", 409, json=taken)["code"] == "slug_taken"

    archived = call(editor, "POST", f"/channels/{first['id']}/archive")
    assert archived["archived_at"] is not None
    assert call(editor, "POST", "/channels/1/archive")["version"] == archived["version"]
    last = call(editor, "POST", "/channels/2/archive", 409)
    assert last["code"] == "last_channel"
    assert [c["id"] for c in call(editor, "GET", "/channels?archived=true")["items"]] == [1]
    assert [c["id"] for c in call(editor, "GET", "/channels?archived=false")["items"]] == [2]
    assert call(editor, "POST", "/channels/1/unarchive")["archived_at"] is None
    assert editor.delete(f"{API}/channels/1").status_code == 405


@pytest.mark.parametrize("path", ["/channels", "/channels/1/rules"])
def test_a_login_is_required(editor_settings: Settings, path: str) -> None:
    with TestClient(create_app(editor_settings), base_url="http://localhost") as client:
        assert client.get(f"{API}{path}").status_code == 401
