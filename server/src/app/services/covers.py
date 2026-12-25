from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import ClassVar, Final, Protocol, final
from uuid import UUID, uuid4

from app.services.errors import InvalidInputError, NotFoundError, TooLargeError
from app.services.unit_of_work import UnitOfWork

MAX_UPLOAD_BYTES: Final[int] = 10 * 1024 * 1024
MAX_PIXELS: Final[int] = 40_000_000

# A cover uploaded in a form that is still open must survive the cleanup.
UNUSED_GRACE: Final[timedelta] = timedelta(days=1)


@final
class CoverTooLargeError(TooLargeError):
    """The uploaded file exceeds the size limit."""

    code: ClassVar[str | None] = "cover_too_large"

    def __init__(self) -> None:
        super().__init__("The image is larger than 10 MiB")


@final
class InvalidImageError(InvalidInputError):
    """The uploaded file cannot be used as a cover."""

    code: ClassVar[str | None] = "invalid_image"


@final
class CoverNotFoundError(NotFoundError):
    """No cover has the requested ID."""

    code: ClassVar[str | None] = "cover_not_found"

    def __init__(self) -> None:
        super().__init__("There is no such cover")


@final
class UnknownCoverError(InvalidInputError):
    """A request refers to a cover that does not exist."""

    code: ClassVar[str | None] = "unknown_cover"

    def __init__(self) -> None:
        super().__init__("There is no cover with this ID; upload it first")


@final
@dataclass(frozen=True, slots=True)
class NormalizedImage:
    """A re-encoded JPEG with its thumbnail."""

    image: bytes
    thumbnail: bytes
    width: int
    height: int


@final
@dataclass(frozen=True, slots=True)
class Cover:
    """A stored cover."""

    id: UUID
    width: int
    height: int


class ImageProcessor(Protocol):
    """Validate and re-encode uploaded images."""

    async def normalize(self, data: bytes) -> NormalizedImage:
        """Return the image as JPEG, or raise `InvalidImageError`."""
        ...


class CoverRepository(Protocol):
    """Store covers within a unit of work."""

    async def add(self, cover: Cover, image: NormalizedImage) -> None:
        """Stage a new cover."""
        ...

    async def exists(self, cover_id: UUID) -> bool:
        """Report whether a cover exists, and keep it until the unit ends."""
        ...

    async def data(self, cover_id: UUID, *, thumbnail: bool) -> bytes | None:
        """Return the JPEG of a cover or of its thumbnail."""
        ...

    async def delete_unused(self, older_than: timedelta, now: datetime) -> int:
        """Delete old covers that nothing refers to, and return their number."""
        ...


class CoverUnit(UnitOfWork, Protocol):
    """A unit of work over covers."""

    @property
    def covers(self) -> CoverRepository:
        """Return the covers of this unit."""
        ...


async def upload_cover(unit: CoverUnit, images: ImageProcessor, data: bytes) -> Cover:
    """Re-encode an uploaded image and store it."""
    if len(data) > MAX_UPLOAD_BYTES:
        raise CoverTooLargeError
    normalized = await images.normalize(data)
    cover = Cover(id=uuid4(), width=normalized.width, height=normalized.height)
    async with unit:
        await unit.covers.add(cover, normalized)
        await unit.commit()
    return cover


async def cover_data(unit: CoverUnit, cover_id: UUID, *, thumbnail: bool) -> bytes:
    """Return the JPEG of a cover."""
    async with unit:
        data = await unit.covers.data(cover_id, thumbnail=thumbnail)
    if data is None:
        raise CoverNotFoundError
    return data


async def require_cover(covers: CoverRepository, cover_id: UUID | None) -> None:
    """Refuse a reference to a cover that does not exist."""
    if cover_id is not None and not await covers.exists(cover_id):
        raise UnknownCoverError


async def clean_covers(unit: CoverUnit, now: datetime) -> int:
    """Delete the covers that nothing uses."""
    async with unit:
        deleted = await unit.covers.delete_unused(UNUSED_GRACE, now)
        await unit.commit()
    return deleted
