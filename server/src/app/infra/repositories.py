from collections.abc import Collection, Mapping, Sequence
from dataclasses import asdict
from datetime import date, datetime, timedelta
from types import TracebackType
from typing import Any, Self, cast, final
from uuid import UUID, uuid4

from sqlalchemy import (
    ColumnElement,
    CursorResult,
    Select,
    delete,
    exists,
    func,
    insert,
    or_,
    select,
    text,
    tuple_,
    update,
)
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.infra.db import SqlUnitOfWork
from app.infra.models import (
    ChannelRow,
    CoverRow,
    EpisodeRow,
    EpisodeTrackRow,
    ProgrammeRow,
    RuleDayRow,
    WindowOptionRow,
    WindowRow,
)
from app.services.catalogue import Hit
from app.services.channels import Channel, ChannelColor, ChannelData
from app.services.covers import Cover, NormalizedImage
from app.services.episodes import (
    Episode,
    EpisodeFilter,
    EpisodeRef,
    EpisodeSummary,
    EpisodeTrack,
    ReadyEpisode,
    Status,
)
from app.services.errors import ConcurrentChangeError
from app.services.programmes import Lock, Programme, ReadyTotals, StartMode
from app.services.rules import DayRef
from app.services.windows import DayRules, Option, Pick, Window


def _programme(row: ProgrammeRow) -> Programme:
    return Programme(
        id=row.id,
        title=row.title,
        slug=row.slug,
        description=row.description,
        color=row.color,
        cover_id=row.cover_id,
        duration_minutes=row.duration_minutes,
        start_mode=cast("StartMode", row.start_mode),
        version=row.version,
        archived_at=row.archived_at,
    )


def _episode(row: EpisodeRow) -> Episode:
    return Episode(
        id=row.id,
        programme_id=row.programme_id,
        number=row.number,
        title=row.title,
        description=row.description,
        cover_id=row.cover_id,
        status=cast("Status", row.status),
        version=row.version,
        updated_by=row.updated_by,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def _episode_values(episode: Episode) -> dict[str, Any]:
    values = asdict(episode)
    del values["created_at"], values["updated_at"]
    return values


def _track(row: EpisodeTrackRow) -> EpisodeTrack:
    return EpisodeTrack(
        key=f"{row.source}:{row.source_key}",
        title=row.title,
        artists=tuple(row.artists),
        duration_ms=row.duration_ms,
        isrc=row.isrc,
        release_title=row.release_title,
        year=row.year,
        label=row.label,
        cover_url=row.cover_url,
    )


def _with_totals() -> Select[UUID, int, int, int]:
    """Select per episode the number of tracks, of unknown durations, and the total length."""
    return select(
        EpisodeTrackRow.episode_id,
        func.count().label("track_count"),
        (func.count() - func.count(EpisodeTrackRow.duration_ms)).label("without_duration"),
        func.coalesce(func.sum(EpisodeTrackRow.duration_ms), 0).label("total_ms"),
    ).group_by(EpisodeTrackRow.episode_id)


@final
class SqlCovers:
    """Covers in Postgres; implements `CoverRepository`."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def add(self, cover: Cover, image: NormalizedImage) -> None:
        """Stage a new cover."""
        await self._session.execute(
            insert(CoverRow).values(
                id=cover.id,
                width=cover.width,
                height=cover.height,
                image=image.image,
                thumbnail=image.thumbnail,
            )
        )

    async def exists(self, cover_id: UUID) -> bool:
        """Report whether a cover exists, and keep it until the unit ends."""
        statement = select(CoverRow.id).where(CoverRow.id == cover_id)
        found = await self._session.scalar(statement.with_for_update(read=True, key_share=True))
        return found is not None

    async def data(self, cover_id: UUID, *, thumbnail: bool) -> bytes | None:
        """Return the JPEG of a cover or of its thumbnail."""
        column = CoverRow.thumbnail if thumbnail else CoverRow.image
        return await self._session.scalar(select(column).where(CoverRow.id == cover_id))

    async def delete_unused(self, older_than: timedelta, now: datetime) -> int:
        """Delete old covers that nothing refers to, and return their number."""
        result = await self._session.execute(
            delete(CoverRow).where(
                CoverRow.created_at < now - older_than,
                ~exists().where(ProgrammeRow.cover_id == CoverRow.id),
                ~exists().where(EpisodeRow.cover_id == CoverRow.id),
            )
        )
        return cast("CursorResult[Any]", result).rowcount


@final
class SqlProgrammes:
    """Programmes in Postgres; implements `ProgrammeRepository`."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get(self, programme_id: UUID, lock: Lock | None = None) -> Programme | None:
        """Find a programme, optionally locking its row until the unit ends."""
        statement = select(ProgrammeRow).where(ProgrammeRow.id == programme_id)
        if lock is not None:
            statement = statement.with_for_update(read=lock == "share")
        row = await self._session.scalar(statement.execution_options(populate_existing=True))
        return None if row is None else _programme(row)

    async def by_ids(self, ids: Collection[UUID]) -> Sequence[Programme]:
        """Return the programmes that exist among the IDs, share-locked."""
        statement = select(ProgrammeRow).where(ProgrammeRow.id.in_(ids)).order_by(ProgrammeRow.id)
        rows = await self._session.scalars(statement.with_for_update(read=True))
        return [_programme(row) for row in rows]

    async def add(self, programme: Programme) -> None:
        """Stage a new programme."""
        await self._session.execute(insert(ProgrammeRow).values(asdict(programme)))

    async def update(self, programme: Programme) -> None:
        """Write every field of a programme."""
        statement = update(ProgrammeRow).where(ProgrammeRow.id == programme.id)
        await self._session.execute(statement.values(asdict(programme)))

    async def delete(self, programme_id: UUID) -> None:
        """Remove a programme that nothing refers to."""
        await self._session.execute(delete(ProgrammeRow).where(ProgrammeRow.id == programme_id))

    async def search(
        self,
        q: str | None,
        archived: bool | None,
        after: tuple[str, UUID] | None,
        limit: int,
    ) -> Sequence[Hit[Programme]]:
        """Return programmes by (lowercase title, ID)."""
        key = func.lower(ProgrammeRow.title)
        statement = select(ProgrammeRow, key).order_by(key, ProgrammeRow.id).limit(limit)
        if q is not None:
            statement = statement.where(ProgrammeRow.title.icontains(q, autoescape=True))
        if archived is not None:
            column = ProgrammeRow.archived_at
            statement = statement.where(column.is_not(None) if archived else column.is_(None))
        if after is not None:
            statement = statement.where(tuple_(key, ProgrammeRow.id) > after)
        rows = await self._session.execute(statement)
        return [Hit(_programme(row), (title, str(row.id))) for row, title in rows]

    async def slugs_like(self, base: str) -> set[str]:
        """Return the slugs that start with the base."""
        statement = select(ProgrammeRow.slug).where(
            ProgrammeRow.slug.startswith(base, autoescape=True)
        )
        return set(await self._session.scalars(statement))

    async def in_rules(self, programme_id: UUID) -> bool:
        """Report whether a window of any channel lists the programme."""
        statement = select(exists().where(WindowOptionRow.programme_id == programme_id))
        return bool(await self._session.scalar(statement))


@final
class SqlEpisodes:
    """Episodes and their tracks in Postgres; implements `EpisodeRepository`."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get(self, episode_id: UUID, *, lock: bool = False) -> Episode | None:
        """Find an episode, optionally locking its row."""
        statement = select(EpisodeRow).where(EpisodeRow.id == episode_id)
        if lock:
            statement = statement.with_for_update()
        row = await self._session.scalar(statement.execution_options(populate_existing=True))
        return None if row is None else _episode(row)

    async def add(self, episode: Episode) -> None:
        """Stage a new episode."""
        await self._session.execute(insert(EpisodeRow).values(_episode_values(episode)))

    async def update(self, episode: Episode) -> None:
        """Write every field of an episode."""
        statement = update(EpisodeRow).where(EpisodeRow.id == episode.id)
        await self._session.execute(statement.values(_episode_values(episode)))

    async def delete(self, episode_id: UUID) -> None:
        """Remove an episode with its tracks."""
        await self._session.execute(delete(EpisodeRow).where(EpisodeRow.id == episode_id))

    async def number_taken(self, programme_id: UUID, number: int) -> bool:
        """Report whether an episode of the programme has the number."""
        statement = select(EpisodeRow.id).where(
            EpisodeRow.programme_id == programme_id,
            EpisodeRow.number == number,
        )
        return await self._session.scalar(statement) is not None

    async def next_numbers(self, programme_ids: Collection[UUID]) -> dict[UUID, int]:
        """Return the highest episode number plus one of every programme with episodes."""
        statement = (
            select(EpisodeRow.programme_id, func.max(EpisodeRow.number) + 1)
            .where(EpisodeRow.programme_id.in_(programme_ids))
            .group_by(EpisodeRow.programme_id)
        )
        return {row[0]: row[1] for row in await self._session.execute(statement)}

    async def ready_counts(self, programme_ids: Collection[UUID]) -> Mapping[UUID, int]:
        """Return the number of ready episodes of every programme that has one."""
        statement = (
            select(EpisodeRow.programme_id, func.count())
            .where(EpisodeRow.programme_id.in_(programme_ids), EpisodeRow.status == "ready")
            .group_by(EpisodeRow.programme_id)
        )
        return {row[0]: row[1] for row in await self._session.execute(statement)}

    async def ready_totals(self, programme_id: UUID) -> Sequence[ReadyTotals]:
        """Return the ready episodes of a programme with their totals."""
        totals = _with_totals().subquery()
        statement = (
            select(
                EpisodeRow.id,
                EpisodeRow.number,
                func.coalesce(totals.c.track_count, 0),
                func.coalesce(totals.c.without_duration, 0),
                func.coalesce(totals.c.total_ms, 0),
            )
            .outerjoin(totals, totals.c.episode_id == EpisodeRow.id)
            .where(EpisodeRow.programme_id == programme_id, EpisodeRow.status == "ready")
            .with_for_update(of=EpisodeRow)
        )
        return [ReadyTotals(*row) for row in await self._session.execute(statement)]

    async def set_draft(self, episode_ids: Collection[UUID]) -> None:
        """Return episodes to draft and raise their versions."""
        await self._session.execute(
            update(EpisodeRow)
            .where(EpisodeRow.id.in_(episode_ids))
            .values(status="draft", version=EpisodeRow.version + 1)
        )

    async def tracks(self, episode_id: UUID) -> tuple[EpisodeTrack, ...]:
        """Return the tracks in order."""
        statement = (
            select(EpisodeTrackRow)
            .where(EpisodeTrackRow.episode_id == episode_id)
            .order_by(EpisodeTrackRow.position)
            .execution_options(populate_existing=True)
        )
        return tuple(_track(row) for row in await self._session.scalars(statement))

    async def replace_tracks(self, episode_id: UUID, tracks: Sequence[EpisodeTrack]) -> None:
        """Replace the whole tracklist."""
        await self._session.execute(
            delete(EpisodeTrackRow).where(EpisodeTrackRow.episode_id == episode_id)
        )
        rows: list[dict[str, Any]] = []
        for position, track in enumerate(tracks, 1):
            values = asdict(track)
            source, _, source_key = values.pop("key").partition(":")
            values["artists"] = list(track.artists)
            rows.append(
                values
                | {
                    "episode_id": episode_id,
                    "position": position,
                    "source": source,
                    "source_key": source_key,
                }
            )
        if rows:
            await self._session.execute(insert(EpisodeTrackRow), rows)

    async def search(
        self,
        where: EpisodeFilter,
        after: tuple[datetime, UUID] | None,
        limit: int,
    ) -> Sequence[Hit[EpisodeSummary]]:
        """Return episodes, the newest first."""
        statement = (
            select(EpisodeRow, ProgrammeRow.title, ProgrammeRow.duration_minutes)
            .join(ProgrammeRow, ProgrammeRow.id == EpisodeRow.programme_id)
            .order_by(EpisodeRow.created_at.desc(), EpisodeRow.id.desc())
            .limit(limit)
        )
        if where.programme_id is not None:
            statement = statement.where(EpisodeRow.programme_id == where.programme_id)
        if where.status is not None:
            statement = statement.where(EpisodeRow.status == where.status)
        if where.q is not None:
            statement = statement.where(
                or_(
                    EpisodeRow.title.icontains(where.q, autoescape=True),
                    ProgrammeRow.title.icontains(where.q, autoescape=True),
                )
            )
        if after is not None:
            statement = statement.where(tuple_(EpisodeRow.created_at, EpisodeRow.id) < after)
        found = (await self._session.execute(statement)).all()

        totals = _with_totals().where(
            EpisodeTrackRow.episode_id.in_([row.id for row, _, _ in found])
        )
        counted = {
            episode_id: (count, missing, total)
            for episode_id, count, missing, total in await self._session.execute(totals)
        }
        hits: list[Hit[EpisodeSummary]] = []
        for row, title, minutes in found:
            summary = EpisodeSummary(_episode(row), title, minutes, *counted.get(row.id, (0, 0, 0)))
            hits.append(Hit(summary, (row.created_at.isoformat(), str(row.id))))
        return hits

    async def usage(
        self,
        keys: Collection[str],
        excluding: UUID,
    ) -> Mapping[str, Sequence[EpisodeRef]]:
        """Return the other episodes that hold each key."""
        if not keys:
            return {}
        pairs = [(source, key) for source, _, key in (k.partition(":") for k in keys)]
        statement = (
            select(
                EpisodeTrackRow.source,
                EpisodeTrackRow.source_key,
                EpisodeRow,
                ProgrammeRow.title,
            )
            .distinct()
            .join(EpisodeRow, EpisodeRow.id == EpisodeTrackRow.episode_id)
            .join(ProgrammeRow, ProgrammeRow.id == EpisodeRow.programme_id)
            .where(
                tuple_(EpisodeTrackRow.source, EpisodeTrackRow.source_key).in_(pairs),
                EpisodeRow.id != excluding,
            )
            .order_by(ProgrammeRow.title, EpisodeRow.number)
        )
        used: dict[str, list[EpisodeRef]] = {}
        for source, source_key, row, title in await self._session.execute(statement):
            reference = EpisodeRef(
                id=row.id,
                programme_id=row.programme_id,
                programme_title=title,
                number=row.number,
                title=row.title,
                status=cast("Status", row.status),
            )
            used.setdefault(f"{source}:{source_key}", []).append(reference)
        return used

    async def ready(self, programme_ids: Collection[UUID]) -> Mapping[UUID, Sequence[ReadyEpisode]]:
        """Return the ready episodes of each programme by number."""
        statement = (
            select(EpisodeRow)
            .where(EpisodeRow.programme_id.in_(programme_ids), EpisodeRow.status == "ready")
            .order_by(EpisodeRow.programme_id, EpisodeRow.number)
        )
        rows = (await self._session.scalars(statement)).all()
        tracks: dict[UUID, list[EpisodeTrack]] = {row.id: [] for row in rows}
        ordered = (
            select(EpisodeTrackRow)
            .where(EpisodeTrackRow.episode_id.in_(tracks))
            .order_by(EpisodeTrackRow.episode_id, EpisodeTrackRow.position)
        )
        for track in await self._session.scalars(ordered):
            tracks[track.episode_id].append(_track(track))
        ready: dict[UUID, list[ReadyEpisode]] = {}
        for row in rows:
            item = ReadyEpisode(_episode(row), tuple(tracks[row.id]))
            ready.setdefault(row.programme_id, []).append(item)
        return ready


def _channel(row: ChannelRow) -> Channel:
    return Channel(
        id=row.id,
        title=row.title,
        slug=row.slug,
        color=cast("ChannelColor", row.color),
        crossfade_seconds=row.crossfade_seconds,
        tags=tuple(row.tags),
        sort_order=row.sort_order,
        version=row.version,
        archived_at=row.archived_at,
    )


@final
class SqlChannels:
    """Channels in Postgres; implements `ChannelRepository`."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get(self, channel_id: int, *, lock: bool = False) -> Channel | None:
        """Find a channel, optionally locking it against other changes of it and its rules."""
        statement = select(ChannelRow).where(ChannelRow.id == channel_id)
        if lock:
            # Leaves inserts that refer to the channel free to share its key.
            statement = statement.with_for_update(key_share=True)
        row = await self._session.scalar(statement.execution_options(populate_existing=True))
        return None if row is None else _channel(row)

    async def list(self, archived: bool | None) -> Sequence[Channel]:
        """Return channels by (sort order, ID)."""
        statement = select(ChannelRow).order_by(ChannelRow.sort_order, ChannelRow.id)
        if archived is not None:
            column = ChannelRow.archived_at
            statement = statement.where(column.is_not(None) if archived else column.is_(None))
        return [_channel(row) for row in await self._session.scalars(statement)]

    async def add(self, data: ChannelData, slug: str) -> Channel:
        """Stage a new channel with the next ID."""
        values = asdict(data) | {"slug": slug, "tags": list(data.tags), "version": 1}
        statement = insert(ChannelRow).values(values).returning(ChannelRow)
        return _channel((await self._session.scalars(statement)).one())

    async def update(self, channel: Channel) -> None:
        """Write every field of a channel."""
        values = asdict(channel) | {"tags": list(channel.tags)}
        del values["id"]
        statement = update(ChannelRow).where(ChannelRow.id == channel.id)
        await self._session.execute(statement.values(values))

    async def slugs_like(self, base: str) -> set[str]:
        """Return the slugs that start with the base."""
        statement = select(ChannelRow.slug).where(ChannelRow.slug.startswith(base, autoescape=True))
        return set(await self._session.scalars(statement))

    async def lock_all(self) -> None:
        """Keep other units from archiving or adding channels until this one ends."""
        await self._session.execute(text("LOCK TABLE channels IN SHARE ROW EXCLUSIVE MODE"))


def _where(ref: DayRef) -> tuple[ColumnElement[bool], ColumnElement[bool]]:
    column = RuleDayRow.weekday == ref.weekday if ref.on is None else RuleDayRow.on_date == ref.on
    return RuleDayRow.channel_id == ref.channel_id, column


@final
class SqlRules:
    """Rules in Postgres; implements `RuleRepository`."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def _load(self, *where: ColumnElement[bool]) -> list[DayRules]:
        statement = select(RuleDayRow).where(*where)
        days = (
            await self._session.scalars(
                statement.order_by(RuleDayRow.weekday, RuleDayRow.on_date).execution_options(
                    populate_existing=True
                )
            )
        ).all()
        windows = (
            await self._session.scalars(
                select(WindowRow)
                .where(WindowRow.day_id.in_([day.id for day in days]))
                .order_by(WindowRow.start_minute)
                .execution_options(populate_existing=True)
            )
        ).all()
        options: dict[UUID, list[Option]] = {window.id: [] for window in windows}
        rows = await self._session.scalars(
            select(WindowOptionRow)
            .where(WindowOptionRow.window_id.in_(options))
            .order_by(WindowOptionRow.weight.desc(), WindowOptionRow.programme_id)
            .execution_options(populate_existing=True)
        )
        for row in rows:
            option = Option(row.programme_id, row.weight, cast("Pick", row.pick), row.rest_days)
            options[row.window_id].append(option)
        return [
            DayRules(
                channel_id=day.channel_id,
                weekday=day.weekday,
                on=day.on_date,
                version=day.version,
                windows=tuple(
                    Window(w.start_minute, w.end_minute, tuple(options[w.id]))
                    for w in windows
                    if w.day_id == day.id
                ),
            )
            for day in days
        ]

    async def days(self, channel_id: int, since: date | None) -> Sequence[DayRules]:
        """Return the saved weekdays and the special dates from `since` on."""
        where = [RuleDayRow.channel_id == channel_id]
        if since is not None:
            where.append(or_(RuleDayRow.on_date.is_(None), RuleDayRow.on_date >= since))
        return await self._load(*where)

    async def day(self, ref: DayRef) -> DayRules | None:
        """Return the saved rules of a weekday or of a date."""
        found = await self._load(*_where(ref))
        return found[0] if found else None

    async def save(self, rules: DayRules, durations: Mapping[UUID, int]) -> None:
        """Replace the rules of a day; `durations` holds the length of every programme."""
        ref = DayRef(rules.channel_id, rules.weekday, rules.on)
        day_id = await self._session.scalar(select(RuleDayRow.id).where(*_where(ref)))
        if day_id is None:
            day_id = uuid4()
            await self._session.execute(
                insert(RuleDayRow).values(
                    id=day_id,
                    channel_id=rules.channel_id,
                    weekday=rules.weekday,
                    on_date=rules.on,
                    version=rules.version,
                )
            )
        else:
            statement = update(RuleDayRow).where(RuleDayRow.id == day_id)
            await self._session.execute(statement.values(version=rules.version))
            await self._session.execute(delete(WindowRow).where(WindowRow.day_id == day_id))

        for window in rules.windows:
            window_id = uuid4()
            await self._session.execute(
                insert(WindowRow).values(
                    id=window_id,
                    day_id=day_id,
                    start_minute=window.start_minute,
                    end_minute=window.end_minute,
                )
            )
            await self._session.execute(
                insert(WindowOptionRow),
                [
                    asdict(option)
                    | {"window_id": window_id, "duration_minutes": durations[option.programme_id]}
                    for option in window.options
                ],
            )

    async def delete(self, ref: DayRef) -> None:
        """Remove the rules of a day."""
        await self._session.execute(delete(RuleDayRow).where(*_where(ref)))


@final
class SqlStore:
    """One transaction over every repository; implements the units of the use cases."""

    def __init__(self, sessions: async_sessionmaker[AsyncSession]) -> None:
        self._unit = SqlUnitOfWork(sessions)

    async def __aenter__(self) -> Self:
        await self._unit.__aenter__()
        return self

    async def __aexit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        await self._unit.__aexit__(exc_type, exc, traceback)

        # A constraint that the checks could not guarantee: another request won the race.
        if isinstance(exc, IntegrityError):
            raise ConcurrentChangeError from exc

    async def commit(self) -> None:
        """Commit the current transaction."""
        try:
            await self._unit.commit()
        except IntegrityError as error:
            raise ConcurrentChangeError from error

    async def rollback(self) -> None:
        """Discard the current transaction."""
        await self._unit.rollback()

    @property
    def covers(self) -> SqlCovers:
        """Return the covers of this unit."""
        return SqlCovers(self._unit.session)

    @property
    def programmes(self) -> SqlProgrammes:
        """Return the programmes of this unit."""
        return SqlProgrammes(self._unit.session)

    @property
    def episodes(self) -> SqlEpisodes:
        """Return the episodes of this unit."""
        return SqlEpisodes(self._unit.session)

    @property
    def channels(self) -> SqlChannels:
        """Return the channels of this unit."""
        return SqlChannels(self._unit.session)

    @property
    def rules(self) -> SqlRules:
        """Return the rules of this unit."""
        return SqlRules(self._unit.session)
