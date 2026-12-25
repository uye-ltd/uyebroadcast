from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query

from app.api.dependencies.catalogue import (
    TrackAudioDependency,
    TracklistSources,
)
from app.api.dependencies.identity import Editor
from app.api.dependencies.store import Store
from app.api.errors import problem_responses
from app.api.v1.schemas import (
    EpisodeChangeOut,
    EpisodeIn,
    EpisodeOut,
    EpisodePage,
    EpisodeParams,
    EpisodeSummaryOut,
    EpisodeUpdate,
    ReleaseIn,
    TracklistIn,
    UsageList,
    UsageOut,
    Version,
)
from app.services.audio import TrackAudio
from app.services.episodes import (
    Edit,
    EpisodeChange,
    EpisodeDetail,
    EpisodeFilter,
    add_release,
    create_episode,
    delete_episode,
    get_episode,
    list_episodes,
    replace_tracks,
    track_usage,
    update_episode,
)
from app.services.identity import Identity

router = APIRouter(prefix="/episodes", tags=["episodes"])


def _author(editor: Identity) -> str:
    return editor.username or editor.subject


async def _out(audio: TrackAudio, detail: EpisodeDetail) -> EpisodeOut:
    playable = await audio.find([track.key for track in detail.tracks])
    return EpisodeOut.of(detail, playable)


async def _change_out(audio: TrackAudio, change: EpisodeChange) -> EpisodeChangeOut:
    return EpisodeChangeOut(
        **(await _out(audio, change.detail)).model_dump(),
        demoted=change.demoted,
        incomplete_release=change.incomplete_release,
    )


@router.get("", name="list")
async def list_all(
    params: Annotated[EpisodeParams, Query()],
    _: Editor,
    store: Store,
) -> EpisodePage:
    """List episodes, the newest first."""
    where = EpisodeFilter(params.programme_id, params.status, params.q)
    page = await list_episodes(store, where, params.cursor, params.limit)
    return EpisodePage(
        items=[EpisodeSummaryOut.of(item) for item in page.items],
        next_cursor=page.next_cursor,
    )


@router.post("", name="create", status_code=201, responses=problem_responses(404, 409))
async def create(
    body: EpisodeIn,
    editor: Editor,
    store: Store,
    audio: TrackAudioDependency,
) -> EpisodeOut:
    """Create an empty draft episode; without a number it takes the next one."""
    return await _out(audio, await create_episode(store, body.data(), _author(editor)))


@router.get("/{episode_id}", name="get", responses=problem_responses(404))
async def get_one(
    episode_id: UUID,
    _: Editor,
    store: Store,
    audio: TrackAudioDependency,
) -> EpisodeOut:
    """Return an episode with its tracks."""
    return await _out(audio, await get_episode(store, episode_id))


@router.put("/{episode_id}", name="update", responses=problem_responses(404, 409))
async def update(
    episode_id: UUID,
    body: EpisodeUpdate,
    editor: Editor,
    store: Store,
    audio: TrackAudioDependency,
) -> EpisodeOut:
    """Change the fields and status of an episode."""
    edit = Edit(episode_id, body.version, _author(editor))
    detail = await update_episode(store, edit, body.data())
    return await _out(audio, detail)


@router.delete(
    "/{episode_id}",
    name="delete",
    status_code=204,
    responses=problem_responses(404, 409),
)
async def delete(
    episode_id: UUID,
    version: Annotated[Version, Query()],
    _: Editor,
    store: Store,
) -> None:
    """Delete an episode."""
    await delete_episode(store, episode_id, version)


@router.put("/{episode_id}/tracks", name="replace_tracks", responses=problem_responses(404, 409))
async def tracks(
    episode_id: UUID,
    body: TracklistIn,
    editor: Editor,
    store: Store,
    sources: TracklistSources,
) -> EpisodeChangeOut:
    """Replace the whole ordered tracklist."""
    edit = Edit(episode_id, body.version, _author(editor))
    change = await replace_tracks(store, sources.catalogue, edit, body.keys)
    return await _change_out(sources.audio, change)


@router.post("/{episode_id}/releases", name="add_release", responses=problem_responses(404, 409))
async def release(
    episode_id: UUID,
    body: ReleaseIn,
    editor: Editor,
    store: Store,
    sources: TracklistSources,
) -> EpisodeChangeOut:
    """Append the tracks of a release."""
    edit = Edit(episode_id, body.version, _author(editor))
    change = await add_release(store, sources.catalogue, edit, body.source, body.release_key)
    return await _change_out(sources.audio, change)


@router.get("/{episode_id}/usage", name="usage", responses=problem_responses(404))
async def usage(episode_id: UUID, _: Editor, store: Store) -> UsageList:
    """Tell which other episodes use the tracks of this one."""
    return UsageList(items=[UsageOut.of(item) for item in await track_usage(store, episode_id)])
