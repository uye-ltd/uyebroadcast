from dataclasses import asdict
from typing import Annotated, Final, Self

from pydantic import BaseModel, Field

from app.services.catalogue import Facet, FacetKind, Release, Source, TrackSnapshot

# Postgres text cannot hold NUL.
NO_NUL: Final[str] = r"^[^\x00]*$"
MAX_YEAR: Final[int] = 9999
MAX_DURATION_MS: Final[int] = 2**31 - 1

type Text = Annotated[str, Field(max_length=200, pattern=NO_NUL)]
type Year = Annotated[int, Field(ge=0, le=MAX_YEAR)]
type Duration = Annotated[int, Field(ge=0, le=MAX_DURATION_MS)]


class PageParams(BaseModel):
    """Query parameters of a paged listing."""

    cursor: str | None = Field(default=None, max_length=2000)
    limit: int = Field(default=50, ge=1, le=100)


class TrackParams(PageParams):
    """Query parameters of the track search."""

    q: Text | None = None
    tags: list[Text] = Field(default_factory=list, max_length=50)
    label_keys: list[Text] = Field(default_factory=list, max_length=50)
    year_from: Year | None = None
    year_to: Year | None = None
    duration_min_ms: Duration | None = None
    duration_max_ms: Duration | None = None


class ReleaseParams(PageParams):
    """Query parameters of the release search; `label` is a label facet key."""

    q: Text | None = None
    year: Year | None = None
    label: Text | None = None
    main_only: bool = True


class Me(BaseModel):
    """The signed-in editor."""

    username: str | None
    roles: list[str]


class TrackOut(BaseModel):
    """A catalogue track."""

    key: str
    title: str
    artists: list[str]
    duration_ms: int | None
    isrc: str | None
    release_title: str | None
    year: int | None
    label: str | None
    cover_url: str | None
    track_id: int
    playable: bool

    @classmethod
    def of(cls, track: TrackSnapshot, *, playable: bool) -> Self:
        """Build the response of a snapshot."""
        return cls.model_validate(asdict(track) | {"playable": playable})


class TrackPage(BaseModel):
    """One page of tracks."""

    items: list[TrackOut]
    next_cursor: str | None


class ReleaseOut(BaseModel):
    """A release; `incomplete` when the catalogue holds fewer tracks than it declares."""

    source: Source
    release_key: str
    title: str
    artists: list[str]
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
    incomplete: bool

    @classmethod
    def of(cls, release: Release) -> Self:
        """Build the response of a release."""
        return cls.model_validate(asdict(release) | {"incomplete": release.incomplete})


class ReleasePage(BaseModel):
    """One page of releases."""

    items: list[ReleaseOut]
    next_cursor: str | None


class ReleaseTrackOut(BaseModel):
    """One position of a release."""

    position: int
    disc_number: int | None
    track_number: int | None
    track: TrackOut


class ReleaseDetailOut(ReleaseOut):
    """A release with its tracks."""

    tracks: list[ReleaseTrackOut]


class FacetOut(BaseModel):
    """A tag or label suggestion."""

    kind: FacetKind
    key: str
    name: str
    tracks: int

    @classmethod
    def of(cls, facet: Facet) -> Self:
        """Build the response of a facet."""
        return cls.model_validate(asdict(facet))


class FacetList(BaseModel):
    """Suggestions, the most used first."""

    items: list[FacetOut]
