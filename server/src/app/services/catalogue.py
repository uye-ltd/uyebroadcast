import base64
import binascii
import json
import math
from collections.abc import Sequence
from dataclasses import dataclass, replace
from typing import ClassVar, Final, Literal, Protocol, final

from app.services.errors import InvalidInputError, NotFoundError, UnavailableError

type Source = Literal["spotify", "bandcamp"]
type FacetKind = Literal["tag", "label"]

# The sort values of the last item of a page; the next page starts after them.
type Position = tuple[str | int | float, ...]

MAX_INTEGER: Final[int] = 2**63 - 1


@final
class CatalogueUnavailableError(UnavailableError):
    """The catalogue is not configured or does not answer."""

    code: ClassVar[str | None] = "catalogue_unavailable"

    def __init__(self) -> None:
        super().__init__("The catalogue is unavailable; try again later")


@final
class ReleaseNotFoundError(NotFoundError):
    """The catalogue has no such release."""

    code: ClassVar[str | None] = "release_not_found"

    def __init__(self) -> None:
        super().__init__("The catalogue has no such release")


@final
class InvalidCursorError(InvalidInputError):
    """The cursor does not belong to this listing."""

    code: ClassVar[str | None] = "invalid_cursor"

    def __init__(self) -> None:
        super().__init__("The cursor is not valid for this search")


@final
@dataclass(frozen=True, slots=True)
class TrackSnapshot:
    """A catalogue track as it can be copied into an episode."""

    # "<source>:<source_key>"; stable across catalogue rebuilds, unlike track_id.
    key: str

    title: str
    artists: tuple[str, ...]
    duration_ms: int | None
    isrc: str | None
    release_title: str | None
    year: int | None
    label: str | None
    cover_url: str | None

    # Equal for keys of one recording; used for repeat warnings only.
    track_id: int


@final
@dataclass(frozen=True, slots=True)
class Release:
    """A Spotify album or a Bandcamp release."""

    source: Source
    release_key: str
    title: str
    artists: tuple[str, ...]
    type: str | None
    released: str | None
    year: int | None
    label: str | None
    label_key: str | None
    cover_url: str | None
    url: str | None
    track_count: int
    total_tracks: int | None
    duration_ms: int | None
    is_main: bool

    @property
    def incomplete(self) -> bool:
        """Report whether the catalogue holds fewer tracks than the release declares."""
        return self.total_tracks is not None and self.track_count < self.total_tracks


@final
@dataclass(frozen=True, slots=True)
class ReleaseTrack:
    """One position of a release."""

    position: int
    disc_number: int | None
    track_number: int | None
    track: TrackSnapshot


@final
@dataclass(frozen=True, slots=True)
class ReleaseDetail:
    """A release with its tracks in release order."""

    release: Release
    tracks: tuple[ReleaseTrack, ...]


@final
@dataclass(frozen=True, slots=True)
class Facet:
    """A tag or label that tracks can be filtered by."""

    kind: FacetKind
    key: str
    name: str
    tracks: int


@final
@dataclass(frozen=True, slots=True)
class TrackQuery:
    """Track filters. Any of the tags and any of the labels must match; ranges are inclusive."""

    q: str | None = None
    tags: tuple[str, ...] = ()
    label_keys: tuple[str, ...] = ()
    year_from: int | None = None
    year_to: int | None = None
    duration_min_ms: int | None = None
    duration_max_ms: int | None = None


@final
@dataclass(frozen=True, slots=True)
class ReleaseQuery:
    """Release filters."""

    q: str | None = None
    year: int | None = None
    label_key: str | None = None
    main_only: bool = True


@final
@dataclass(frozen=True, slots=True)
class Hit[T]:
    """A search result with its place in the order."""

    item: T
    position: Position


@final
@dataclass(frozen=True, slots=True)
class Page[T]:
    """One page of results."""

    items: tuple[T, ...]
    next_cursor: str | None


@final
@dataclass(frozen=True, slots=True)
class Resolution:
    """Snapshots of the keys the catalogue knows, and the keys it does not."""

    tracks: tuple[TrackSnapshot, ...]
    missing: tuple[str, ...]


class Catalogue(Protocol):
    """Read the track catalogue; every method raises `CatalogueUnavailableError`."""

    async def search_tracks(
        self,
        query: TrackQuery,
        after: Position | None,
        limit: int,
    ) -> Sequence[Hit[TrackSnapshot]]:
        """Return tracks by (rank, source, source_key) with `q`, else by descending track_id."""
        ...

    async def search_releases(
        self,
        query: ReleaseQuery,
        after: Position | None,
        limit: int,
    ) -> Sequence[Hit[Release]]:
        """Return releases by (rank, source, release_key) with `q`, else without the rank."""
        ...

    async def release(self, source: Source, release_key: str) -> ReleaseDetail | None:
        """Return a release with every position, or None."""
        ...

    async def facets(self, kind: FacetKind, q: str | None, limit: int) -> Sequence[Facet]:
        """Return facets with a word of the name starting with `q`, the most used first."""
        ...

    async def tracks_by_key(self, keys: Sequence[tuple[str, str]]) -> Sequence[TrackSnapshot]:
        """Return the tracks of the known (source, source_key) pairs, under those keys."""
        ...


def encode_cursor(position: Position) -> str:
    """Render a position as an opaque URL-safe cursor."""
    return base64.urlsafe_b64encode(json.dumps(position).encode()).decode()


def decode_cursor(cursor: str, shape: tuple[type, ...]) -> Position:
    """Read a cursor whose values have the given types."""
    try:
        values = json.loads(base64.b64decode(cursor, altchars=b"-_", validate=True))
    except (binascii.Error, ValueError, RecursionError) as error:
        raise InvalidCursorError from error
    if not isinstance(values, list) or len(values) != len(shape):
        raise InvalidCursorError
    if not all(map(_fits, values, shape, strict=True)):
        raise InvalidCursorError
    return tuple(values)


def _fits(value: object, expected: type) -> bool:
    if type(value) is not expected:
        return False
    if isinstance(value, int):
        return abs(value) <= MAX_INTEGER
    if isinstance(value, float):
        return math.isfinite(value)
    return "\x00" not in str(value)


def _page[T](hits: Sequence[Hit[T]], limit: int) -> Page[T]:
    more = len(hits) > limit
    hits = hits[:limit]
    cursor = encode_cursor(hits[-1].position) if more else None
    return Page(tuple(hit.item for hit in hits), cursor)


def _text(q: str | None) -> str | None:
    return (q or "").strip() or None


async def search_tracks(
    catalogue: Catalogue,
    query: TrackQuery,
    cursor: str | None,
    limit: int,
) -> Page[TrackSnapshot]:
    """Return one page of tracks."""
    query = replace(query, q=_text(query.q))
    shape: tuple[type, ...] = (int,) if query.q is None else (float, str, str)
    after = None if cursor is None else decode_cursor(cursor, shape)
    return _page(await catalogue.search_tracks(query, after, limit + 1), limit)


async def search_releases(
    catalogue: Catalogue,
    query: ReleaseQuery,
    cursor: str | None,
    limit: int,
) -> Page[Release]:
    """Return one page of releases."""
    query = replace(query, q=_text(query.q))
    shape: tuple[type, ...] = (str, str) if query.q is None else (float, str, str)
    after = None if cursor is None else decode_cursor(cursor, shape)
    return _page(await catalogue.search_releases(query, after, limit + 1), limit)


async def get_release(catalogue: Catalogue, source: Source, release_key: str) -> ReleaseDetail:
    """Return a release, listing each recording once, at its first position.

    A source may list one recording at several positions (market substitutes of one track).
    """
    detail = await catalogue.release(source, release_key)
    if detail is None:
        raise ReleaseNotFoundError
    first: dict[int, ReleaseTrack] = {}
    for item in detail.tracks:
        first.setdefault(item.track.track_id, item)
    return replace(detail, tracks=tuple(first.values()))


async def search_facets(
    catalogue: Catalogue,
    kind: FacetKind,
    q: str | None,
    limit: int,
) -> Sequence[Facet]:
    """Suggest tags or labels."""
    return await catalogue.facets(kind, _text(q), limit)


async def resolve(catalogue: Catalogue, keys: Sequence[str]) -> Resolution:
    """Snapshot tracks by key, in the order asked; unknown and malformed keys are missing."""
    wanted = tuple(dict.fromkeys(keys))
    pairs = [(source, key) for source, _, key in (k.partition(":") for k in wanted) if key]
    found = {track.key: track for track in await catalogue.tracks_by_key(pairs)}
    return Resolution(
        tracks=tuple(found[key] for key in wanted if key in found),
        missing=tuple(key for key in wanted if key not in found),
    )
