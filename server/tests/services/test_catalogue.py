import base64
from collections.abc import Sequence
from typing import cast

import pytest

from app.services.catalogue import (
    Catalogue,
    InvalidCursorError,
    TrackQuery,
    decode_cursor,
    encode_cursor,
    resolve,
    search_tracks,
)


def raw(text: str) -> str:
    return base64.urlsafe_b64encode(text.encode()).decode()


def test_a_cursor_keeps_its_values() -> None:
    position = (0.6079271, "spotify", "Ключ")

    assert decode_cursor(encode_cursor(position), (float, str, str)) == position


@pytest.mark.parametrize(
    "cursor",
    [
        "!",
        raw("{"),
        raw("{}"),
        raw("[1, 2]"),
        raw('["1"]'),
        raw("[true]"),
        raw("[99999999999999999999]"),
        raw("[" * 100_000),
    ],
)
def test_a_foreign_cursor_is_refused(cursor: str) -> None:
    with pytest.raises(InvalidCursorError):
        decode_cursor(cursor, (int,))


@pytest.mark.parametrize(("text", "kind"), [("[NaN]", float), ('["a\\u0000"]', str)])
def test_a_value_postgres_cannot_take_is_refused(text: str, kind: type) -> None:
    with pytest.raises(InvalidCursorError):
        decode_cursor(raw(text), (kind,))


class Empty:
    """A catalogue that records what it is asked."""

    def __init__(self) -> None:
        self.asked: list[object] = []

    async def search_tracks(self, query: TrackQuery, after: object, limit: int) -> Sequence[object]:
        self.asked.append((query.q, after, limit))
        return []

    async def tracks_by_key(self, keys: Sequence[tuple[str, str]]) -> Sequence[object]:
        self.asked.append(keys)
        return []


async def test_a_blank_search_text_is_no_search_text() -> None:
    catalogue = Empty()

    page = await search_tracks(cast("Catalogue", catalogue), TrackQuery(q="  "), None, 5)

    assert page.next_cursor is None
    assert catalogue.asked == [(None, None, 6)]


async def test_malformed_keys_are_missing_and_not_looked_up() -> None:
    catalogue = Empty()

    found = await resolve(cast("Catalogue", catalogue), ["nothing", "spotify:", "spotify:a", ""])

    assert found.missing == ("nothing", "spotify:", "spotify:a", "")
    assert catalogue.asked == [[("spotify", "a")]]
