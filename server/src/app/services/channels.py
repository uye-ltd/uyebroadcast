from collections.abc import Sequence
from dataclasses import dataclass, replace
from datetime import datetime
from typing import ClassVar, Literal, Protocol, final

from app.services.errors import ConflictError, NotFoundError, StaleVersionError
from app.services.outbox import SCHEMA_VERSION, Message, OutboxRepository
from app.services.slugs import slugify, unique_slug
from app.services.unit_of_work import UnitOfWork

# The colours uyeradio knows.
type ChannelColor = Literal["blue", "red"]


@final
class ChannelNotFoundError(NotFoundError):
    """No channel has the requested ID."""

    code: ClassVar[str | None] = "channel_not_found"

    def __init__(self) -> None:
        super().__init__("There is no such channel")


@final
class ChannelSlugTakenError(ConflictError):
    """Another channel has the slug."""

    code: ClassVar[str | None] = "slug_taken"

    def __init__(self) -> None:
        super().__init__("Another channel has this slug")


@final
class LastChannelError(ConflictError):
    """The radio needs at least one channel."""

    code: ClassVar[str | None] = "last_channel"

    def __init__(self) -> None:
        super().__init__("The last active channel cannot be archived")


@final
@dataclass(frozen=True, slots=True)
class ChannelData:
    """The editable fields of a channel; a missing slug is derived or kept."""

    title: str
    slug: str | None
    color: ChannelColor
    crossfade_seconds: int
    tags: tuple[str, ...]
    sort_order: int


@final
@dataclass(frozen=True, slots=True)
class Channel:
    """A station of the radio."""

    # Part of the message contracts: given once and never reused.
    id: int

    title: str
    slug: str
    color: ChannelColor
    crossfade_seconds: int
    tags: tuple[str, ...]
    sort_order: int
    version: int = 1
    archived_at: datetime | None = None

    @property
    def crossfade(self) -> bool:
        """Report whether tracks fade into each other, as the channel list message says it."""
        return self.crossfade_seconds > 0


class ChannelRepository(Protocol):
    """Store channels within a unit of work."""

    async def get(self, channel_id: int, *, lock: bool = False) -> Channel | None:
        """Find a channel, optionally locking it against other changes of it and its rules."""
        ...

    async def list(self, archived: bool | None) -> Sequence[Channel]:
        """Return channels by (sort order, ID)."""
        ...

    async def add(self, data: ChannelData, slug: str) -> Channel:
        """Stage a new channel with the next ID."""
        ...

    async def update(self, channel: Channel) -> None:
        """Write every field of a channel."""
        ...

    async def slugs_like(self, base: str) -> set[str]:
        """Return the slugs that start with the base."""
        ...

    async def lock_all(self) -> None:
        """Keep other units from changing or adding channels until this one ends."""
        ...


class ChannelUnit(UnitOfWork, Protocol):
    """A unit of work over channels."""

    @property
    def channels(self) -> ChannelRepository:
        """Return the channels of this unit."""
        ...

    @property
    def outbox(self) -> OutboxRepository:
        """Return the outbox of this unit."""
        ...


def channels_message(channels: Sequence[Channel]) -> Message:
    """Build the snapshot of the active channels from the list of all channels.

    Channels are never deleted and every change raises a version, so the sum of versions grows
    with every change.
    """
    return Message(
        routing_key="channels",
        payload={
            "schema": SCHEMA_VERSION,
            "version": sum(channel.version for channel in channels),
            "channels": [
                {
                    "id": channel.id,
                    "slug": channel.slug,
                    "color": channel.color,
                    "crossfade": channel.crossfade,
                    "tags": list(channel.tags),
                }
                for channel in channels
                if channel.archived_at is None
            ],
        },
    )


async def _send_list(unit: ChannelUnit) -> None:
    await unit.outbox.add(channels_message(await unit.channels.list(archived=None)))


async def require_channel(
    channels: ChannelRepository,
    channel_id: int,
    *,
    lock: bool = False,
) -> Channel:
    """Return a channel that must exist."""
    channel = await channels.get(channel_id, lock=lock)
    if channel is None:
        raise ChannelNotFoundError
    return channel


async def _free_slug(channels: ChannelRepository, requested: str | None, title: str) -> str:
    base = requested or slugify(title) or "channel"
    taken = await channels.slugs_like(base)
    if requested is None:
        return unique_slug(base, taken)
    if requested in taken:
        raise ChannelSlugTakenError
    return requested


async def list_channels(unit: ChannelUnit, archived: bool | None) -> Sequence[Channel]:
    """Return the channels in their order."""
    async with unit:
        return await unit.channels.list(archived)


async def get_channel(unit: ChannelUnit, channel_id: int) -> Channel:
    """Return one channel."""
    async with unit:
        return await require_channel(unit.channels, channel_id)


async def create_channel(unit: ChannelUnit, data: ChannelData) -> Channel:
    """Create a channel."""
    async with unit:
        await unit.channels.lock_all()
        slug = await _free_slug(unit.channels, data.slug, data.title)
        channel = await unit.channels.add(data, slug)
        await _send_list(unit)
        await unit.commit()
    return channel


async def update_channel(
    unit: ChannelUnit,
    channel_id: int,
    version: int,
    data: ChannelData,
) -> Channel:
    """Replace the fields of a channel."""
    async with unit:
        await unit.channels.lock_all()
        current = await require_channel(unit.channels, channel_id, lock=True)
        if current.version != version:
            raise StaleVersionError
        slug = current.slug
        if data.slug is not None and data.slug != slug:
            slug = await _free_slug(unit.channels, data.slug, data.title)
        channel = replace(
            current,
            title=data.title,
            slug=slug,
            color=data.color,
            crossfade_seconds=data.crossfade_seconds,
            tags=data.tags,
            sort_order=data.sort_order,
            version=version + 1,
        )
        await unit.channels.update(channel)
        await _send_list(unit)
        await unit.commit()
    return channel


async def set_channel_archived(
    unit: ChannelUnit,
    channel_id: int,
    at: datetime | None,
) -> Channel:
    """Archive a channel at the given time, or bring it back with None."""
    async with unit:
        await unit.channels.lock_all()
        channel = await require_channel(unit.channels, channel_id, lock=True)
        if (channel.archived_at is None) != (at is None):
            if at is not None and len(await unit.channels.list(archived=False)) == 1:
                raise LastChannelError
            channel = replace(channel, archived_at=at, version=channel.version + 1)
            await unit.channels.update(channel)
            await _send_list(unit)
        await unit.commit()
    return channel
