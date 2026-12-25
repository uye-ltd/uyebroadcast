from typing import Annotated

from fastapi import Depends

from app.api.dependencies.container import get_container
from app.container import AppContainer
from app.services.timing import Clock


def get_clock(container: Annotated[AppContainer, Depends(get_container)]) -> Clock:
    """Return the clock of the current application."""
    return container.clock


ClockDependency = Annotated[Clock, Depends(get_clock)]
