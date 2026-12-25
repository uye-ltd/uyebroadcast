from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import ClassVar, Protocol, final

from app.services.errors import NotFoundError


@final
class AudioNotFoundError(NotFoundError):
    """No audio file is known for the track."""

    code: ClassVar[str | None] = "audio_not_found"

    def __init__(self) -> None:
        super().__init__("There is no audio for this track")


class TrackAudio(Protocol):
    """Map track keys to audio files."""

    async def find(self, keys: Sequence[str]) -> Mapping[str, Path]:
        """Return the file of every key that has one."""
        ...


async def audio_file(audio: TrackAudio, key: str) -> Path:
    """Return the audio file of a track."""
    path = (await audio.find([key])).get(key)
    if path is None:
        raise AudioNotFoundError
    return path
