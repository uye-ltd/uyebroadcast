from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import datetime
from typing import ClassVar, Final, Literal, Protocol, final, override
from uuid import UUID, uuid4

from app.services.catalogue import (
    Catalogue,
    Hit,
    InvalidCursorError,
    Page,
    Source,
    TrackSnapshot,
    decode_cursor,
    encode_cursor,
    get_release,
    resolve,
)
from app.services.covers import CoverRepository, require_cover
from app.services.errors import ConflictError, InvalidInputError, NotFoundError, StaleVersionError
from app.services.programmes import (
    Lock,
    Programme,
    ProgrammeEpisodes,
    ProgrammeNotFoundError,
    ProgrammeRepository,
)
from app.services.timing import Fit, can_be_ready, fit_of, slot_ms
from app.services.unit_of_work import UnitOfWork

type Status = Literal["draft", "ready"]

MAX_TRACKS: Final[int] = 1000


@final
class EpisodeNotFoundError(NotFoundError):
    """No episode has the requested ID."""

    code: ClassVar[str | None] = "episode_not_found"

    def __init__(self) -> None:
        super().__init__("There is no such episode")


@final
class EpisodeNumberTakenError(ConflictError):
    """The programme already has an episode with the number."""

    code: ClassVar[str | None] = "episode_number_taken"

    def __init__(self) -> None:
        super().__init__("The programme already has an episode with this number")


@final
class EpisodeNotReadyError(ConflictError):
    """The tracklist cannot go on air."""

    code: ClassVar[str | None] = "episode_not_ready"

    def __init__(self) -> None:
        super().__init__(
            "A ready episode needs tracks with known durations, at most 5 minutes short of the slot"
        )


@final
class UnknownTracksError(InvalidInputError):
    """Some keys name no catalogue track."""

    code: ClassVar[str | None] = "unknown_tracks"

    def __init__(self, keys: Sequence[str]) -> None:
        super().__init__("The catalogue has no track with some of the keys")
        self.keys = tuple(keys)

    @property
    @override
    def errors(self) -> list[dict[str, str]]:
        """List the unknown keys."""
        return [{"key": key} for key in self.keys]


@final
class TracklistTooLongError(InvalidInputError):
    """The tracklist exceeds the limit."""

    code: ClassVar[str | None] = "tracklist_too_long"

    def __init__(self) -> None:
        super().__init__(f"An episode holds at most {MAX_TRACKS} tracks")


@final
@dataclass(frozen=True, slots=True)
class EpisodeTrack:
    """The stored copy of a catalogue track."""

    key: str
    title: str
    artists: tuple[str, ...]
    duration_ms: int | None
    isrc: str | None
    release_title: str | None
    year: int | None
    label: str | None
    cover_url: str | None


@final
@dataclass(frozen=True, slots=True)
class Episode:
    """An episode of a programme without its tracks."""

    id: UUID
    programme_id: UUID
    number: int
    title: str | None
    description: str
    cover_id: UUID | None
    status: Status
    version: int
    updated_by: str
    created_at: datetime | None = None
    updated_at: datetime | None = None


@final
@dataclass(frozen=True, slots=True)
class EpisodeSummary:
    """An episode in a list, with its totals."""

    episode: Episode
    programme_title: str
    duration_minutes: int
    track_count: int
    without_duration: int
    total_ms: int

    @property
    def slot_ms(self) -> int:
        """Return the length of the programme's slot."""
        return slot_ms(self.duration_minutes)

    @property
    def fit(self) -> Fit:
        """Compare the tracks with the slot."""
        return fit_of(self.total_ms, self.slot_ms)


@final
@dataclass(frozen=True, slots=True)
class Repeat:
    """A track that occurs more than once in an episode."""

    key: str
    positions: tuple[int, ...]


class Tracklist:
    """Ordered tracks that fill a slot."""

    __slots__ = ()

    tracks: tuple[EpisodeTrack, ...]

    @property
    def slot_ms(self) -> int:
        """Return the length of the slot."""
        raise NotImplementedError

    @property
    def total_ms(self) -> int:
        """Return the length of the tracks whose duration is known."""
        return sum(track.duration_ms or 0 for track in self.tracks)

    @property
    def fit(self) -> Fit:
        """Compare the tracks with the slot."""
        return fit_of(self.total_ms, self.slot_ms)

    @property
    def without_duration(self) -> tuple[int, ...]:
        """Return the positions of tracks of unknown length."""
        return tuple(n for n, track in enumerate(self.tracks, 1) if track.duration_ms is None)

    @property
    def repeats(self) -> tuple[Repeat, ...]:
        """Return the tracks listed more than once."""
        positions: dict[str, list[int]] = {}
        for number, track in enumerate(self.tracks, 1):
            positions.setdefault(track.key, []).append(number)
        return tuple(Repeat(key, tuple(found)) for key, found in positions.items() if found[1:])

    @property
    def can_be_ready(self) -> bool:
        """Report whether the tracks may go on air."""
        return can_be_ready(
            len(self.tracks),
            len(self.without_duration),
            self.total_ms,
            self.slot_ms,
        )


@final
@dataclass(frozen=True, slots=True)
class EpisodeDetail(Tracklist):
    """An episode with its programme and tracks."""

    episode: Episode
    programme: Programme
    tracks: tuple[EpisodeTrack, ...]

    @property
    @override
    def slot_ms(self) -> int:
        """Return the length of the programme's slot."""
        return slot_ms(self.programme.duration_minutes)


@final
@dataclass(frozen=True, slots=True)
class EpisodeChange:
    """A changed episode; `demoted` when the change returned it to draft."""

    detail: EpisodeDetail
    demoted: bool = False

    # Set when a release was added that the catalogue holds only in part.
    incomplete_release: bool = False


@final
@dataclass(frozen=True, slots=True)
class EpisodeRef:
    """An episode that uses a track."""

    id: UUID
    programme_id: UUID
    programme_title: str
    number: int
    title: str | None
    status: Status


@final
@dataclass(frozen=True, slots=True)
class TrackUsage:
    """Where else a track of an episode is used."""

    key: str
    episodes: tuple[EpisodeRef, ...]


@final
@dataclass(frozen=True, slots=True)
class ReadyEpisode:
    """An episode that may go on air, with its tracks."""

    episode: Episode
    tracks: tuple[EpisodeTrack, ...]


@final
@dataclass(frozen=True, slots=True)
class Edit:
    """Who changes which episode, and the version they read."""

    episode_id: UUID
    version: int
    author: str


@final
@dataclass(frozen=True, slots=True)
class EpisodeData:
    """The editable fields of an episode besides its tracks."""

    number: int
    title: str | None
    description: str
    cover_id: UUID | None
    status: Status


@final
@dataclass(frozen=True, slots=True)
class NewEpisode:
    """What a new episode starts with; a missing number is the next one."""

    programme_id: UUID
    number: int | None
    title: str | None
    description: str
    cover_id: UUID | None


@final
@dataclass(frozen=True, slots=True)
class EpisodeFilter:
    """Which episodes to list."""

    programme_id: UUID | None = None
    status: Status | None = None
    q: str | None = None


class EpisodeRepository(ProgrammeEpisodes, Protocol):
    """Store episodes and their tracks within a unit of work."""

    async def get(self, episode_id: UUID, *, lock: bool = False) -> Episode | None:
        """Find an episode, optionally locking its row."""
        ...

    async def add(self, episode: Episode) -> None:
        """Stage a new episode."""
        ...

    async def update(self, episode: Episode) -> None:
        """Write every field of an episode."""
        ...

    async def delete(self, episode_id: UUID) -> None:
        """Remove an episode with its tracks."""
        ...

    async def number_taken(self, programme_id: UUID, number: int) -> bool:
        """Report whether an episode of the programme has the number."""
        ...

    async def tracks(self, episode_id: UUID) -> tuple[EpisodeTrack, ...]:
        """Return the tracks in order."""
        ...

    async def replace_tracks(self, episode_id: UUID, tracks: Sequence[EpisodeTrack]) -> None:
        """Replace the whole tracklist."""
        ...

    async def search(
        self,
        where: EpisodeFilter,
        after: tuple[datetime, UUID] | None,
        limit: int,
    ) -> Sequence[Hit[EpisodeSummary]]:
        """Return episodes, the newest first."""
        ...

    async def usage(
        self,
        keys: Collection[str],
        excluding: UUID,
    ) -> Mapping[str, Sequence[EpisodeRef]]:
        """Return the other episodes that hold each key."""
        ...

    async def ready(self, programme_ids: Collection[UUID]) -> Mapping[UUID, Sequence[ReadyEpisode]]:
        """Return the ready episodes of each programme by number, kept until the unit ends."""
        ...

    async def versions(self, episode_ids: Collection[UUID]) -> Mapping[UUID, int]:
        """Return the current version of every episode that exists among the IDs."""
        ...


class EpisodeUnit(UnitOfWork, Protocol):
    """A unit of work over episodes."""

    @property
    def episodes(self) -> EpisodeRepository:
        """Return the episodes of this unit."""
        ...

    @property
    def programmes(self) -> ProgrammeRepository:
        """Return the programmes of this unit."""
        ...

    @property
    def covers(self) -> CoverRepository:
        """Return the covers of this unit."""
        ...


def _copy(track: TrackSnapshot) -> EpisodeTrack:
    duration = track.duration_ms
    return EpisodeTrack(
        key=track.key,
        title=track.title or track.key,
        artists=tuple(artist for artist in track.artists if artist),
        duration_ms=duration if duration is not None and duration > 0 else None,
        isrc=track.isrc,
        release_title=track.release_title,
        year=track.year,
        label=track.label,
        cover_url=track.cover_url,
    )


async def _detail(unit: EpisodeUnit, episode: Episode, lock: Lock | None) -> EpisodeDetail:
    programme = await unit.programmes.get(episode.programme_id, lock)
    if programme is None:
        raise ProgrammeNotFoundError
    return EpisodeDetail(episode, programme, await unit.episodes.tracks(episode.id))


async def _require(unit: EpisodeUnit, episode_id: UUID) -> Episode:
    episode = await unit.episodes.get(episode_id)
    if episode is None:
        raise EpisodeNotFoundError
    return episode


async def _locked(unit: EpisodeUnit, episode_id: UUID, version: int) -> EpisodeDetail:
    """Lock the programme, then the episode, so a duration change cannot interleave."""
    found = await _require(unit, episode_id)
    await unit.programmes.get(found.programme_id, "share")
    episode = await unit.episodes.get(episode_id, lock=True)
    if episode is None:
        raise EpisodeNotFoundError
    if episode.version != version:
        raise StaleVersionError
    return await _detail(unit, episode, None)


async def get_episode(unit: EpisodeUnit, episode_id: UUID) -> EpisodeDetail:
    """Return an episode with its tracks."""
    async with unit:
        return await _detail(unit, await _require(unit, episode_id), None)


async def create_episode(unit: EpisodeUnit, new: NewEpisode, author: str) -> EpisodeDetail:
    """Create an empty draft episode."""
    async with unit:
        # The lock keeps two new episodes from taking the same suggested number.
        programme = await unit.programmes.get(new.programme_id, "update")
        if programme is None:
            raise ProgrammeNotFoundError
        await require_cover(unit.covers, new.cover_id)
        number = new.number
        if number is None:
            numbers = await unit.episodes.next_numbers([programme.id])
            number = numbers.get(programme.id, 1)
        if await unit.episodes.number_taken(programme.id, number):
            raise EpisodeNumberTakenError
        episode = Episode(
            id=uuid4(),
            programme_id=programme.id,
            number=number,
            title=new.title,
            description=new.description,
            cover_id=new.cover_id,
            status="draft",
            version=1,
            updated_by=author,
        )
        await unit.episodes.add(episode)
        detail = await _detail(unit, await _require(unit, episode.id), None)
        await unit.commit()
    return detail


async def update_episode(
    unit: EpisodeUnit,
    edit: Edit,
    data: EpisodeData,
) -> EpisodeDetail:
    """Change the fields of an episode; `ready` is refused while the tracks do not fit."""
    async with unit:
        current = await _locked(unit, edit.episode_id, edit.version)
        await require_cover(unit.covers, data.cover_id)
        number = data.number
        if number != current.episode.number and await unit.episodes.number_taken(
            current.programme.id,
            number,
        ):
            raise EpisodeNumberTakenError
        if data.status == "ready" and not current.can_be_ready:
            raise EpisodeNotReadyError
        episode = replace(
            current.episode,
            number=number,
            title=data.title,
            description=data.description,
            cover_id=data.cover_id,
            status=data.status,
            version=edit.version + 1,
            updated_by=edit.author,
        )
        await unit.episodes.update(episode)
        detail = await _detail(unit, await _require(unit, edit.episode_id), None)
        await unit.commit()
    return detail


async def delete_episode(unit: EpisodeUnit, episode_id: UUID, version: int) -> None:
    """Delete an episode."""
    async with unit:
        await _locked(unit, episode_id, version)
        await unit.episodes.delete(episode_id)
        await unit.commit()


async def _store_tracks(
    unit: EpisodeUnit,
    edit: Edit,
    tracks: Sequence[EpisodeTrack],
) -> EpisodeChange:
    """Write a tracklist; a ready episode that no longer fits returns to draft."""
    if len(tracks) > MAX_TRACKS:
        raise TracklistTooLongError
    async with unit:
        current = await _locked(unit, edit.episode_id, edit.version)
        changed = replace(current, tracks=tuple(tracks))
        demoted = current.episode.status == "ready" and not changed.can_be_ready
        episode = replace(
            current.episode,
            status="draft" if demoted else current.episode.status,
            version=edit.version + 1,
            updated_by=edit.author,
        )
        await unit.episodes.replace_tracks(edit.episode_id, tracks)
        await unit.episodes.update(episode)
        detail = await _detail(unit, await _require(unit, edit.episode_id), None)
        await unit.commit()
    return EpisodeChange(detail, demoted)


async def _stored(unit: EpisodeUnit, edit: Edit) -> EpisodeDetail:
    async with unit:
        detail = await _detail(unit, await _require(unit, edit.episode_id), None)
    if detail.episode.version != edit.version:
        raise StaleVersionError
    return detail


async def resolve_tracks(
    catalogue: Catalogue,
    stored: Sequence[EpisodeTrack],
    keys: Sequence[str],
) -> tuple[EpisodeTrack, ...]:
    """Return the tracks of the keys; only keys that are not stored are read from the catalogue."""
    if len(keys) > MAX_TRACKS:
        raise TracklistTooLongError
    known = {track.key: track for track in stored}
    new = [key for key in keys if key not in known]
    if new:
        # Call it outside a transaction: the catalogue is another server.
        resolution = await resolve(catalogue, new)
        if resolution.missing:
            raise UnknownTracksError(resolution.missing)
        known |= {track.key: _copy(track) for track in resolution.tracks}
    return tuple(known[key] for key in keys)


async def replace_tracks(
    unit: EpisodeUnit,
    catalogue: Catalogue,
    edit: Edit,
    keys: Sequence[str],
) -> EpisodeChange:
    """Set the ordered tracklist."""
    current = await _stored(unit, edit)
    return await _store_tracks(unit, edit, await resolve_tracks(catalogue, current.tracks, keys))


async def add_release(
    unit: EpisodeUnit,
    catalogue: Catalogue,
    edit: Edit,
    source: Source,
    release_key: str,
) -> EpisodeChange:
    """Append every track of a release, warning when the catalogue lacks some of them."""
    current = await _stored(unit, edit)
    release = await get_release(catalogue, source, release_key)
    added = [_copy(item.track) for item in release.tracks]
    change = await _store_tracks(unit, edit, [*current.tracks, *added])
    return replace(change, incomplete_release=release.release.incomplete)


async def track_usage(unit: EpisodeUnit, episode_id: UUID) -> tuple[TrackUsage, ...]:
    """Tell which other episodes hold the tracks of an episode."""
    async with unit:
        await _require(unit, episode_id)
        tracks = await unit.episodes.tracks(episode_id)
        keys = tuple(dict.fromkeys(track.key for track in tracks))
        used = await unit.episodes.usage(keys, episode_id)
    return tuple(TrackUsage(key, tuple(used[key])) for key in keys if key in used)


def _after(cursor: str | None) -> tuple[datetime, UUID] | None:
    if cursor is None:
        return None
    created, episode_id = decode_cursor(cursor, (str, str))
    try:
        at = datetime.fromisoformat(str(created))
        identifier = UUID(str(episode_id))
    except ValueError as error:
        raise InvalidCursorError from error
    if at.tzinfo is None:
        raise InvalidCursorError
    return at, identifier


async def list_episodes(
    unit: EpisodeUnit,
    where: EpisodeFilter,
    cursor: str | None,
    limit: int,
) -> Page[EpisodeSummary]:
    """Return one page of episodes, the newest first."""
    after = _after(cursor)
    where = replace(where, q=(where.q or "").strip() or None)
    async with unit:
        hits = await unit.episodes.search(where, after, limit + 1)
    more = len(hits) > limit
    hits = hits[:limit]
    return Page(
        tuple(hit.item for hit in hits),
        encode_cursor(hits[-1].position) if more else None,
    )
