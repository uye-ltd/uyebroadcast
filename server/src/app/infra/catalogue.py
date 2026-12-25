import asyncio
from collections.abc import AsyncIterator, Sequence
from contextlib import asynccontextmanager
from typing import Final, Literal, final

import structlog
from sqlalchemy import RowMapping, TextClause, text
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine, create_async_engine

from app.config.settings import CatalogSettings
from app.core.metrics import STORAGE_AVAILABLE
from app.infra.db import RUNTIME_DRIVER, describe_url, with_driver
from app.services.catalogue import (
    CatalogueUnavailableError,
    Facet,
    FacetKind,
    Hit,
    Position,
    Release,
    ReleaseDetail,
    ReleaseQuery,
    ReleaseTrack,
    Source,
    TrackQuery,
    TrackSnapshot,
)

# A text search ranks at most this many matches; see docs/catalogue.md.
CANDIDATES: Final[int] = 5000

# Local to the transaction, so they hold behind PgBouncer in transaction mode. Custom plans let
# the planner see the searched words: common and rare ones need different indexes.
TRANSACTION_SETTINGS: Final[TextClause] = text(
    "SELECT set_config('statement_timeout', :timeout, true),"
    " set_config('plan_cache_mode', 'force_custom_plan', true)"
)

TRACK_COLUMNS: Final[str] = (
    "track_id, source, source_key, title, artists, duration_ms, isrc, year,"
    " release_title, label, cover_url"
)
RELEASE_COLUMNS: Final[str] = (
    "source, source_key, title, artists, type, released, year, label, label_key, cover_url,"
    " url, track_count, total_tracks, duration_ms, is_main"
)

logger = structlog.get_logger()


def _snapshot(row: RowMapping, key: str | None = None) -> TrackSnapshot:
    return TrackSnapshot(
        key=key or f"{row['source']}:{row['source_key']}",
        title=row["title"] or "",
        artists=tuple(row["artists"] or ()),
        duration_ms=row["duration_ms"],
        isrc=row["isrc"],
        release_title=row["release_title"],
        year=row["year"],
        label=row["label"],
        cover_url=row["cover_url"],
        track_id=row["track_id"],
    )


def _release(row: RowMapping) -> Release:
    return Release(
        source=row["source"],
        release_key=row["source_key"],
        title=row["title"] or "",
        artists=tuple(row["artists"] or ()),
        type=row["type"],
        released=row["released"],
        year=row["year"],
        label=row["label"],
        label_key=row["label_key"],
        cover_url=row["cover_url"],
        url=row["url"],
        track_count=row["track_count"] or 0,
        total_tracks=row["total_tracks"],
        duration_ms=row["duration_ms"],
        is_main=bool(row["is_main"]),
    )


def _ranked_sql(view: str, columns: str, where: list[str], newest: str, paged: bool) -> str:
    """Rank a bounded, deterministic set of text matches."""
    matches = " AND ".join(["search @@ published.search_query(:q)", *where])
    after = (
        "WHERE rank < :rank OR (rank = :rank AND (source, source_key) > (:source, :source_key))"
        if paged
        else ""
    )
    # Every interpolated part is a constant of this module; values are bound parameters.
    return f"""
        WITH candidates AS MATERIALIZED (
            SELECT {columns}, search FROM {view} WHERE {matches} ORDER BY {newest} LIMIT :cap
        ), ranked AS (
            SELECT {columns}, ts_rank(search, published.search_query(:q))::float8 AS rank
            FROM candidates
        )
        SELECT * FROM ranked {after} ORDER BY rank DESC, source, source_key LIMIT :limit
    """  # noqa: S608


def _track_filters(query: TrackQuery) -> tuple[list[str], dict[str, object]]:
    filters: tuple[tuple[str, str, object], ...] = (
        ("tags", "tags && CAST(:tags AS text[])", list(query.tags) or None),
        ("labels", "label_keys && CAST(:labels AS text[])", list(query.label_keys) or None),
        ("year_from", "year >= :year_from", query.year_from),
        ("year_to", "year <= :year_to", query.year_to),
        ("duration_min", "duration_ms >= :duration_min", query.duration_min_ms),
        ("duration_max", "duration_ms <= :duration_max", query.duration_max_ms),
    )
    where = [condition for _, condition, value in filters if value is not None]
    return where, {name: value for name, _, value in filters if value is not None}


def _after_rank(after: Position | None) -> dict[str, object]:
    return {} if after is None else dict(zip(("rank", "source", "source_key"), after, strict=True))


@final
class SqlCatalogue:
    """Read uyecat's `published` schema; implements `Catalogue`.

    Opening connects to nothing: an unset or unreachable catalogue fails only its own queries.
    """

    def __init__(self, settings: CatalogSettings) -> None:
        self._settings = settings
        self._engine: AsyncEngine | None = None

    def open(self) -> None:
        """Create the engine of read-only transactions, if the catalogue is configured."""
        settings = self._settings
        if settings.url is None:
            return
        url = settings.url.get_secret_value()
        self._engine = create_async_engine(
            with_driver(url, RUNTIME_DRIVER),
            pool_size=settings.pool_size,
            max_overflow=settings.max_overflow,
            pool_timeout=settings.statement_timeout,
            pool_pre_ping=True,
            connect_args={
                "timeout": settings.statement_timeout,
                # The client gives up later than the server, if the server cannot answer.
                "command_timeout": settings.statement_timeout + 1,
            },
            execution_options={"postgresql_readonly": True},
        )
        logger.info("catalogue_opened", url=describe_url(url))

    async def close(self) -> None:
        """Dispose of the engine and its connections."""
        if self._engine is not None:
            await self._engine.dispose()
        self._engine = None

    async def check(self) -> Literal["ok", "unavailable", "disabled"]:
        """Report whether the published schema answers, and record it as a metric."""
        if self._engine is None:
            return "disabled"
        try:
            async with asyncio.timeout(self._settings.statement_timeout):
                await self._rows("SELECT 1 FROM published.tracks LIMIT 1", {})
        except CatalogueUnavailableError, TimeoutError:
            STORAGE_AVAILABLE.labels(backend="catalogue").set(0)
            return "unavailable"
        STORAGE_AVAILABLE.labels(backend="catalogue").set(1)
        return "ok"

    @asynccontextmanager
    async def reading(self) -> AsyncIterator[AsyncConnection]:
        """Run one read-only transaction with a statement timeout."""
        if self._engine is None:
            raise CatalogueUnavailableError
        timeout = str(int(self._settings.statement_timeout * 1000))
        try:
            async with self._engine.connect() as connection, connection.begin():
                await connection.execute(TRANSACTION_SETTINGS, {"timeout": timeout})
                yield connection
        # Drivers raise their own errors, OSError and TimeoutError; all mean the same to a caller.
        except Exception as error:
            logger.warning("catalogue_query_failed", exc_info=True)
            raise CatalogueUnavailableError from error

    async def _rows(self, sql: str, params: dict[str, object]) -> Sequence[RowMapping]:
        async with self.reading() as connection:
            return (await connection.execute(text(sql), params)).mappings().all()

    async def search_tracks(
        self,
        query: TrackQuery,
        after: Position | None,
        limit: int,
    ) -> Sequence[Hit[TrackSnapshot]]:
        """Search `published.tracks`."""
        where, params = _track_filters(query)
        params["limit"] = limit

        if query.q is None:
            if after is not None:
                where.append("track_id < :after")
                params["after"] = after[0]
            condition = f"WHERE {' AND '.join(where)}" if where else ""
            sql = f"SELECT {TRACK_COLUMNS} FROM published.tracks {condition}"  # noqa: S608
            rows = await self._rows(f"{sql} ORDER BY track_id DESC LIMIT :limit", params)
            return [Hit(_snapshot(row), (row["track_id"],)) for row in rows]

        params |= {"q": query.q, "cap": CANDIDATES} | _after_rank(after)
        sql = _ranked_sql(
            "published.tracks",
            TRACK_COLUMNS,
            where,
            "track_id DESC",
            after is not None,
        )
        rows = await self._rows(sql, params)
        return [
            Hit(_snapshot(row), (row["rank"], row["source"], row["source_key"])) for row in rows
        ]

    async def search_releases(
        self,
        query: ReleaseQuery,
        after: Position | None,
        limit: int,
    ) -> Sequence[Hit[Release]]:
        """Search `published.releases`."""
        where = ["is_main"] if query.main_only else []
        params: dict[str, object] = {"limit": limit}
        if query.year is not None:
            where.append("year = :year")
            params["year"] = query.year
        if query.label_key is not None:
            where.append("label_key = :label")
            params["label"] = query.label_key

        if query.q is None:
            if after is not None:
                where.append("(source, source_key) > (:source, :source_key)")
                params |= {"source": after[0], "source_key": after[1]}
            condition = f"WHERE {' AND '.join(where)}" if where else ""
            sql = f"SELECT {RELEASE_COLUMNS} FROM published.releases {condition}"  # noqa: S608
            rows = await self._rows(f"{sql} ORDER BY source, source_key LIMIT :limit", params)
            return [Hit(_release(row), (row["source"], row["source_key"])) for row in rows]

        params |= {"q": query.q, "cap": CANDIDATES} | _after_rank(after)
        sql = _ranked_sql(
            "published.releases",
            RELEASE_COLUMNS,
            where,
            "source, source_key",
            after is not None,
        )
        rows = await self._rows(sql, params)
        return [Hit(_release(row), (row["rank"], row["source"], row["source_key"])) for row in rows]

    async def release(self, source: Source, release_key: str) -> ReleaseDetail | None:
        """Read a release and its positions in one transaction."""
        params = {"source": source, "key": release_key}
        header = text(
            f"SELECT {RELEASE_COLUMNS} FROM published.releases"  # noqa: S608
            " WHERE source = :source AND source_key = :key"
        )
        # The release titles the snapshot, not the recording's own representative release.
        items = text(
            "SELECT i.position, i.disc_number, i.track_number, i.track_key, t.track_id,"
            " t.title, t.artists, t.duration_ms, t.isrc"
            " FROM published.release_tracks i JOIN published.tracks t ON t.track_id = i.track_id"
            " WHERE i.source = :source AND i.release_key = :key ORDER BY i.position"
        )
        async with self.reading() as connection:
            row = (await connection.execute(header, params)).mappings().one_or_none()
            if row is None:
                return None
            rows = (await connection.execute(items, params)).mappings().all()

        release = _release(row)
        return ReleaseDetail(
            release,
            tuple(
                ReleaseTrack(
                    position=item["position"],
                    disc_number=item["disc_number"],
                    track_number=item["track_number"],
                    track=TrackSnapshot(
                        key=f"{source}:{item['track_key']}",
                        title=item["title"] or "",
                        artists=tuple(item["artists"] or ()),
                        duration_ms=item["duration_ms"],
                        isrc=item["isrc"],
                        release_title=release.title,
                        year=release.year,
                        label=release.label,
                        cover_url=release.cover_url,
                        track_id=item["track_id"],
                    ),
                )
                for item in rows
            ),
        )

    async def facets(self, kind: FacetKind, q: str | None, limit: int) -> Sequence[Facet]:
        """Read `published.facets`."""
        condition = ""
        params: dict[str, object] = {"kind": kind, "limit": limit}
        if q is not None:
            escaped = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            condition = "AND (name ILIKE :start OR name ILIKE :word)"
            params |= {"start": f"{escaped}%", "word": f"% {escaped}%"}
        sql = f"SELECT kind, key, name, tracks FROM published.facets WHERE kind = :kind {condition}"  # noqa: S608
        rows = await self._rows(f"{sql} ORDER BY tracks DESC, key LIMIT :limit", params)
        return [Facet(row["kind"], row["key"], row["name"], row["tracks"]) for row in rows]

    async def tracks_by_key(self, keys: Sequence[tuple[str, str]]) -> Sequence[TrackSnapshot]:
        """Look keys up in `published.track_keys`; any member of a recording works."""
        columns = ", ".join(f"t.{column}" for column in TRACK_COLUMNS.split(", "))
        rows = await self._rows(
            f"SELECT k.source AS asked_source, k.source_key AS asked_key, {columns}"  # noqa: S608
            " FROM unnest(CAST(:sources AS text[]), CAST(:keys AS text[])) AS w(source, source_key)"
            " JOIN published.track_keys k"
            " ON k.source = w.source AND k.source_key = w.source_key"
            " JOIN published.tracks t ON t.track_id = k.track_id",
            {"sources": [source for source, _ in keys], "keys": [key for _, key in keys]},
        )
        return [_snapshot(row, f"{row['asked_source']}:{row['asked_key']}") for row in rows]
