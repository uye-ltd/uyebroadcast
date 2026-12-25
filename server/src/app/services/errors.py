from collections.abc import Sequence
from typing import Any, ClassVar, final


class ServiceError(Exception):
    """Base class for expected use-case failures rendered by HTTP handlers."""

    # Stable machine-readable identifier in the problem body.
    code: ClassVar[str | None] = None

    @property
    def errors(self) -> Sequence[dict[str, Any]] | None:
        """Return the items of the problem that the client can act on."""
        return None


class NotFoundError(ServiceError):
    """The requested resource does not exist."""


class ConflictError(ServiceError):
    """The request conflicts with the current state of a resource."""


class InvalidInputError(ServiceError):
    """The request is well formed but its content cannot be used."""


class UnauthorizedError(ServiceError):
    """The request needs a login."""


class ForbiddenError(ServiceError):
    """The signed-in person may not do this."""


class TooLargeError(ServiceError):
    """An uploaded file is larger than allowed."""


class UnavailableError(ServiceError):
    """A service that the request depends on does not answer."""


@final
class StaleVersionError(ConflictError):
    """The resource changed since the caller read it."""

    code: ClassVar[str | None] = "stale_version"

    def __init__(self) -> None:
        super().__init__("Somebody else changed this; reload and try again")


@final
class ConcurrentChangeError(ConflictError):
    """Another request got there first and the change no longer fits."""

    code: ClassVar[str | None] = "concurrent_change"

    def __init__(self) -> None:
        super().__init__("The data changed meanwhile; reload and try again")
