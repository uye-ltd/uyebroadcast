from collections.abc import Sequence
from typing import Annotated

from fastapi import APIRouter, Path, Query

from app.api.dependencies.catalogue import CatalogueDependency, TrackAudioDependency
from app.api.dependencies.identity import Editor
from app.api.errors import problem_responses
from app.api.v1.schemas import (
    NO_NUL,
    FacetList,
    FacetOut,
    ReleaseDetailOut,
    ReleaseOut,
    ReleasePage,
    ReleaseParams,
    ReleaseTrackOut,
    TrackOut,
    TrackPage,
    TrackParams,
)
from app.services.audio import TrackAudio
from app.services.catalogue import (
    FacetKind,
    ReleaseQuery,
    Source,
    TrackQuery,
    TrackSnapshot,
    get_release,
    search_facets,
    search_releases,
    search_tracks,
)

router = APIRouter(prefix="/catalogue", tags=["catalogue"])


async def _tracks_out(audio: TrackAudio, tracks: Sequence[TrackSnapshot]) -> list[TrackOut]:
    playable = await audio.find([track.key for track in tracks])
    return [TrackOut.of(track, playable=track.key in playable) for track in tracks]


@router.get("/tracks")
async def tracks(
    params: Annotated[TrackParams, Query()],
    _: Editor,
    catalogue: CatalogueDependency,
    audio: TrackAudioDependency,
) -> TrackPage:
    """Search tracks: word beginnings, best first; without `q`, the newest first."""
    query = TrackQuery(
        q=params.q,
        tags=tuple(params.tags),
        label_keys=tuple(params.label_keys),
        year_from=params.year_from,
        year_to=params.year_to,
        duration_min_ms=params.duration_min_ms,
        duration_max_ms=params.duration_max_ms,
    )
    page = await search_tracks(catalogue, query, params.cursor, params.limit)
    return TrackPage(items=await _tracks_out(audio, page.items), next_cursor=page.next_cursor)


@router.get("/releases")
async def releases(
    params: Annotated[ReleaseParams, Query()],
    _: Editor,
    catalogue: CatalogueDependency,
) -> ReleasePage:
    """Search releases, main copies only unless `main_only` is false."""
    query = ReleaseQuery(
        q=params.q,
        year=params.year,
        label_key=params.label,
        main_only=params.main_only,
    )
    page = await search_releases(catalogue, query, params.cursor, params.limit)
    return ReleasePage(
        items=[ReleaseOut.of(release) for release in page.items],
        next_cursor=page.next_cursor,
    )


@router.get("/releases/{source}/{release_key:path}", responses=problem_responses(404))
async def release(
    source: Source,
    release_key: Annotated[str, Path(max_length=300, pattern=NO_NUL)],
    _: Editor,
    catalogue: CatalogueDependency,
    audio: TrackAudioDependency,
) -> ReleaseDetailOut:
    """Return a release and its tracks, each recording once."""
    detail = await get_release(catalogue, source, release_key)
    items = await _tracks_out(audio, [item.track for item in detail.tracks])
    return ReleaseDetailOut(
        **ReleaseOut.of(detail.release).model_dump(),
        tracks=[
            ReleaseTrackOut(
                position=item.position,
                disc_number=item.disc_number,
                track_number=item.track_number,
                track=out,
            )
            for item, out in zip(detail.tracks, items, strict=True)
        ],
    )


@router.get("/facets")
async def facets(
    _: Editor,
    catalogue: CatalogueDependency,
    kind: FacetKind,
    q: Annotated[str | None, Query(max_length=200, pattern=NO_NUL)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> FacetList:
    """Suggest tags or labels with their track counts."""
    found = await search_facets(catalogue, kind, q, limit)
    return FacetList(items=[FacetOut.of(facet) for facet in found])
