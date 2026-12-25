import pytest
from pydantic import SecretStr
from sqlalchemy import text

from app.config import CatalogSettings
from app.infra.catalogue import SqlCatalogue
from app.services.catalogue import (
    CatalogueUnavailableError,
    TrackQuery,
    resolve,
    search_tracks,
)

UNREACHABLE = SecretStr("postgresql+asyncpg://reader:secret@127.0.0.1:1/uyecat")


async def test_resolve_snapshots_any_member_key(catalogue: SqlCatalogue) -> None:
    keys = ["bandcamp:track:9", "spotify:trk1copy", "spotify:gone", "spotify:trk1copy"]

    found = await resolve(catalogue, keys)

    assert [track.key for track in found.tracks] == ["bandcamp:track:9", "spotify:trk1copy"]
    assert [track.track_id for track in found.tracks] == [4, 1]
    assert found.tracks[1].title == "Archangel"
    assert found.tracks[1].release_title == "Untrue"
    assert found.missing == ("spotify:gone",)


async def test_transactions_are_read_only(catalogue: SqlCatalogue) -> None:
    with pytest.raises(CatalogueUnavailableError):
        async with catalogue.reading() as connection:
            await connection.execute(text("DELETE FROM catalog.track_facets"))


async def test_a_slow_query_is_cancelled(catalogue_url: str) -> None:
    settings = CatalogSettings(url=SecretStr(catalogue_url), statement_timeout=0.2)
    catalogue = SqlCatalogue(settings)
    catalogue.open()

    with pytest.raises(CatalogueUnavailableError):
        async with catalogue.reading() as connection:
            await connection.execute(text("SELECT pg_sleep(1)"))

    await catalogue.close()


@pytest.mark.parametrize("url", [None, UNREACHABLE])
async def test_an_unset_or_unreachable_catalogue(url: SecretStr | None) -> None:
    catalogue = SqlCatalogue(CatalogSettings(url=url))
    catalogue.open()

    assert await catalogue.check() == ("disabled" if url is None else "unavailable")
    with pytest.raises(CatalogueUnavailableError):
        await search_tracks(catalogue, TrackQuery(), None, 5)
    await catalogue.close()
