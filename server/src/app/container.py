from collections.abc import AsyncIterator
from contextlib import AsyncExitStack, asynccontextmanager
from dataclasses import dataclass
from datetime import time
from functools import partial
from typing import final

import structlog

from app.config import Settings
from app.core.metrics import BROKER_CONNECTED, OUTBOX_OLDEST_AGE, TOMORROW_READY
from app.infra.catalogue import SqlCatalogue
from app.infra.db import Database
from app.infra.demo_audio import DemoAudio
from app.infra.images import PillowImages
from app.infra.keycloak import open_keycloak
from app.infra.rabbitmq import RabbitBroker
from app.infra.repositories import SqlStore
from app.infra.scheduler import Job, Scheduler, utc_now
from app.services.aired import Play, record_play
from app.services.channels import list_channels
from app.services.covers import clean_covers
from app.services.day_planning import JOB_AUTHOR, DayExistsError, create_day, due_dates
from app.services.day_views import tomorrow_ready
from app.services.identity import IdentityVerifier
from app.services.outbox import outbox_age, purge_outbox
from app.services.timing import Clock

logger = structlog.get_logger()


@final
@dataclass(frozen=True)
class AppContainer:
    """Hold the resources owned by one application."""

    settings: Settings
    database: Database
    catalogue: SqlCatalogue
    audio: DemoAudio
    images: PillowImages
    clock: Clock

    # None without Keycloak: no access token is accepted.
    identities: IdentityVerifier | None

    # None without a broker URL: nothing is exchanged with uyeradio.
    broker: RabbitBroker | None


async def refresh_metrics(container: AppContainer) -> None:
    """Bring the gauges up to date before a scrape."""
    if await container.database.check():
        await measure_tomorrow(container.database, container.clock)
        await measure_outbox(container.database)
    await container.catalogue.check()


async def measure_tomorrow(database: Database, clock: Clock) -> None:
    """Record for every active channel whether tomorrow is ready; keep the values on a failure."""
    try:
        ready = await tomorrow_ready(SqlStore(database.sessions), clock)
    except Exception:
        logger.warning("tomorrow_check_failed", exc_info=True)
        return
    TOMORROW_READY.clear()
    for slug, value in ready.items():
        TOMORROW_READY.labels(channel=slug).set(value)


async def measure_outbox(database: Database) -> None:
    """Record how long the oldest message has waited; keep the value on a failure."""
    try:
        age = await outbox_age(SqlStore(database.sessions))
    except Exception:
        logger.warning("outbox_check_failed", exc_info=True)
        return
    OUTBOX_OLDEST_AGE.set(age)


async def purge_published(database: Database, clock: Clock) -> None:
    """Delete the outbox messages published long ago."""
    await purge_outbox(SqlStore(database.sessions), clock())


async def clean_unused_covers(database: Database, clock: Clock) -> None:
    """Delete the covers that nothing uses."""
    await clean_covers(SqlStore(database.sessions), clock())


async def build_days(database: Database, daily_at: time, clock: Clock) -> None:
    """Build the missing days of every active channel; one failure does not stop the others."""
    dates = due_dates(clock(), daily_at)
    channels = await list_channels(SqlStore(database.sessions), archived=False)
    for channel in channels:
        for on in dates:
            log = logger.bind(channel=channel.slug, date=on.isoformat())
            store = SqlStore(database.sessions)
            try:
                view = await create_day(store, clock, channel.id, on, JOB_AUTHOR)
            except DayExistsError:
                continue
            except Exception:
                log.exception("day_build_failed")
            else:
                log.info("day_built", status=view.day.status)


def jobs(database: Database, daily_at: time, clock: Clock) -> list[Job]:
    """Return the jobs of the daily run."""
    return [
        Job("build_days", partial(build_days, database, daily_at, clock)),
        Job("clean_covers", partial(clean_unused_covers, database, clock)),
        Job("purge_outbox", partial(purge_published, database, clock)),
    ]


async def _record(database: Database, play: Play) -> bool:
    return await record_play(SqlStore(database.sessions), play)


def open_broker(settings: Settings, database: Database, clock: Clock) -> RabbitBroker | None:
    """Create the broker client, or report that there is none to talk to."""
    # Without a URL this stays 0 too: a deployment that forgot it must raise the alert.
    BROKER_CONNECTED.set(0)
    if settings.broker.url is None:
        logger.warning("broker_disabled")
        return None
    return RabbitBroker(
        settings.broker.url.get_secret_value(),
        partial(SqlStore, database.sessions),
        partial(_record, database),
        clock=clock,
        wake=database.outbox_added,
    )


@asynccontextmanager
async def open_container(
    settings: Settings,
    clock: Clock = utc_now,
) -> AsyncIterator[AppContainer]:
    """Open the application's resources; close them in reverse order."""
    async with AsyncExitStack() as stack:
        database = Database(settings.database)
        stack.push_async_callback(database.close)
        await database.open()

        catalogue = SqlCatalogue(settings.catalog)
        stack.push_async_callback(catalogue.close)
        catalogue.open()

        identities: IdentityVerifier | None = None
        if settings.keycloak is not None:
            identities = await stack.enter_async_context(open_keycloak(settings.keycloak))

        broker = open_broker(settings, database, clock)
        if broker is not None:
            stack.push_async_callback(broker.aclose)
            broker.start()

        if settings.schedule.enabled:
            daily_at = settings.schedule.daily_at
            scheduler = Scheduler(
                jobs(database, daily_at, clock),
                daily_at=daily_at,
                clock=clock,
            )
            stack.push_async_callback(scheduler.aclose)
            scheduler.start()

        yield AppContainer(
            settings=settings,
            database=database,
            catalogue=catalogue,
            audio=DemoAudio(settings.demo_audio_dir),
            images=PillowImages(),
            clock=clock,
            identities=identities,
            broker=broker,
        )
