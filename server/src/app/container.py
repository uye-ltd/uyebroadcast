from collections.abc import AsyncIterator
from contextlib import AsyncExitStack, asynccontextmanager
from dataclasses import dataclass
from typing import final

from app.config import Settings
from app.infra.catalogue import SqlCatalogue
from app.infra.db import Database
from app.infra.demo_audio import DemoAudio
from app.infra.keycloak import open_keycloak
from app.infra.scheduler import Job, Scheduler
from app.services.identity import IdentityVerifier


@final
@dataclass(frozen=True)
class AppContainer:
    """Hold the resources owned by one application."""

    settings: Settings
    database: Database
    catalogue: SqlCatalogue
    audio: DemoAudio

    # None without Keycloak: no access token is accepted.
    identities: IdentityVerifier | None


async def refresh_metrics(container: AppContainer) -> None:
    """Bring the gauges up to date before a scrape."""
    await container.database.check()
    await container.catalogue.check()


def jobs() -> list[Job]:
    """Return the jobs of the daily run; none is registered yet."""
    return []


@asynccontextmanager
async def open_container(settings: Settings) -> AsyncIterator[AppContainer]:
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

        if settings.schedule.enabled:
            scheduler = Scheduler(jobs(), daily_at=settings.schedule.daily_at)
            stack.push_async_callback(scheduler.aclose)
            scheduler.start()

        yield AppContainer(
            settings=settings,
            database=database,
            catalogue=catalogue,
            audio=DemoAudio(settings.demo_audio_dir),
            identities=identities,
        )
