from typing import Annotated, Final

from fastapi import APIRouter, Path
from fastapi.responses import FileResponse

from app.api.dependencies.catalogue import TrackAudioDependency
from app.api.dependencies.identity import Editor
from app.api.errors import problem_responses
from app.services.audio import audio_file

# Only the client of the editor may keep a copy; nginx must pass the file through unbuffered.
HEADERS: Final[dict[str, str]] = {
    "Cache-Control": "private, max-age=3600",
    "X-Accel-Buffering": "no",
}

router = APIRouter(prefix="/audio", tags=["audio"], responses=problem_responses(404))

Key = Annotated[str, Path(max_length=300)]


@router.get(
    "/{key}",
    response_class=FileResponse,
    responses={
        200: {"content": {"audio/mpeg": {}}},
        206: {"description": "Partial Content", "content": {"audio/mpeg": {}}},
    },
)
async def track(key: Key, _: Editor, audio: TrackAudioDependency) -> FileResponse:
    """Stream the audio of a track; HTTP Range is supported."""
    path = await audio_file(audio, key)
    return FileResponse(path, media_type="audio/mpeg", headers=HEADERS)


@router.head("/{key}", include_in_schema=False)
async def track_head(key: Key, editor: Editor, audio: TrackAudioDependency) -> FileResponse:
    """Describe the audio of a track."""
    return await track(key, editor, audio)
