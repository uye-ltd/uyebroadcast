from dataclasses import dataclass
from typing import Annotated, final

from fastapi import Depends

from app.api.dependencies.container import get_container
from app.container import AppContainer
from app.services.audio import TrackAudio
from app.services.catalogue import Catalogue


def get_catalogue(container: Annotated[AppContainer, Depends(get_container)]) -> Catalogue:
    """Return the catalogue of the current application."""
    return container.catalogue


def get_track_audio(container: Annotated[AppContainer, Depends(get_container)]) -> TrackAudio:
    """Return the audio files of the current application."""
    return container.audio


CatalogueDependency = Annotated[Catalogue, Depends(get_catalogue)]
TrackAudioDependency = Annotated[TrackAudio, Depends(get_track_audio)]


@final
@dataclass(frozen=True, slots=True)
class Sources:
    """Where the tracks of a tracklist come from."""

    catalogue: Catalogue
    audio: TrackAudio


def get_sources(catalogue: CatalogueDependency, audio: TrackAudioDependency) -> Sources:
    """Return the catalogue and the audio of the current application."""
    return Sources(catalogue, audio)


TracklistSources = Annotated[Sources, Depends(get_sources)]
