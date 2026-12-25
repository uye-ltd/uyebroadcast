from datetime import UTC, datetime, timedelta
from uuid import uuid4

from fastapi.testclient import TestClient

from app.config import Settings
from app.infra.db import Database
from app.infra.repositories import SqlStore
from app.services.covers import MAX_UPLOAD_BYTES, clean_covers
from tests.api.conftest import API, MakeEpisode, MakeProgramme, call, picture


def upload(editor: TestClient, data: bytes, status: int = 201) -> dict[str, object]:
    files = {"file": ("cover.png", data, "image/png")}
    result: dict[str, object] = call(editor, "POST", "/covers", status, files=files)
    return result


def test_a_cover_is_reencoded_and_cached(editor: TestClient) -> None:
    cover = upload(editor, picture((2400, 1200), mode="RGBA"))

    assert (cover["width"], cover["height"]) == (2000, 1000)
    image = editor.get(f"{API}/covers/{cover['id']}/image")
    assert image.status_code == 200
    assert image.headers["content-type"] == "image/jpeg"
    assert image.headers["cache-control"] == "private, max-age=31536000, immutable"
    assert image.content.startswith(b"\xff\xd8")
    thumbnail = editor.get(f"{API}/covers/{cover['id']}/thumbnail")
    assert len(thumbnail.content) < len(image.content)
    assert thumbnail.headers["etag"] != image.headers["etag"]

    etag = image.headers["etag"]
    repeated = editor.get(
        f"{API}/covers/{cover['id']}/image",
        headers={"If-None-Match": f'"other", W/{etag}'},
    )
    assert repeated.status_code == 304
    assert repeated.content == b""


def test_bad_uploads(editor: TestClient) -> None:
    assert upload(editor, b"not an image", 422)["code"] == "invalid_image"
    assert upload(editor, b"x" * (MAX_UPLOAD_BYTES + 1), 413)["code"] == "cover_too_large"
    assert upload(editor, b"x" * (MAX_UPLOAD_BYTES + 100_000), 413)["status"] == 413
    assert call(editor, "GET", f"/covers/{uuid4()}/image", 404)["code"] == "cover_not_found"


def test_unknown_covers_cannot_be_used(
    editor: TestClient,
    make_programme: MakeProgramme,
    make_episode: MakeEpisode,
) -> None:
    body = {"title": "A", "color": "#000000", "duration_minutes": 5, "cover_id": str(uuid4())}

    assert call(editor, "POST", "/programmes", 422, json=body)["code"] == "unknown_cover"


async def test_only_unused_old_covers_are_cleaned(
    editor: TestClient,
    editor_settings: Settings,
    make_programme: MakeProgramme,
    make_episode: MakeEpisode,
) -> None:
    used, on_episode, unused = [upload(editor, picture()) for _ in range(3)]
    programme = make_programme(cover_id=used["id"])
    make_episode(programme, cover_id=on_episode["id"])

    database = Database(editor_settings.database)
    await database.open()
    try:
        now = datetime.now(UTC)
        assert await clean_covers(SqlStore(database.sessions), now) == 0
        assert await clean_covers(SqlStore(database.sessions), now + timedelta(days=2)) == 1
    finally:
        await database.close()

    for cover, status in ((used, 200), (on_episode, 200), (unused, 404)):
        assert editor.get(f"{API}/covers/{cover['id']}/image").status_code == status
