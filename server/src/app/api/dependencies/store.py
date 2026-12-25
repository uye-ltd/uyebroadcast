from typing import Annotated

from fastapi import Depends

from app.api.dependencies.container import get_container
from app.container import AppContainer
from app.infra.repositories import SqlStore
from app.services.covers import ImageProcessor


def get_store(container: Annotated[AppContainer, Depends(get_container)]) -> SqlStore:
    """Return a new unit of work over the application database."""
    return SqlStore(container.database.sessions)


def get_images(container: Annotated[AppContainer, Depends(get_container)]) -> ImageProcessor:
    """Return the image processor of the current application."""
    return container.images


Store = Annotated[SqlStore, Depends(get_store)]
ImagesDependency = Annotated[ImageProcessor, Depends(get_images)]
