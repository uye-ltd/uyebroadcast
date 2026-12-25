from uuid import uuid4

import pytest

from app.infra.db import Database
from app.infra.repositories import SqlStore
from app.services.episodes import Episode, EpisodeTrack, Status
from app.services.errors import ConcurrentChangeError
from app.services.programmes import Programme


def programme(slug: str = "night") -> Programme:
    return Programme(
        id=uuid4(),
        title="Night",
        slug=slug,
        description="",
        color="#000000",
        cover_id=None,
        duration_minutes=5,
        start_mode="hard",
    )


@pytest.fixture
async def store(database: Database) -> SqlStore:
    return SqlStore(database.sessions)


async def test_ready_episodes_come_with_their_tracks(store: SqlStore) -> None:
    owner = programme()
    track = EpisodeTrack("bandcamp:track:9", "T", ("A",), 1000, None, None, None, None, None)
    states: tuple[tuple[int, Status], ...] = ((2, "ready"), (1, "ready"), (3, "draft"))
    episodes = [
        Episode(uuid4(), owner.id, number, None, "", None, status, 1, "demo")
        for number, status in states
    ]
    async with store:
        await store.programmes.add(owner)
        for episode in episodes:
            await store.episodes.add(episode)
        await store.episodes.replace_tracks(episodes[0].id, [track])
        await store.commit()

    async with store:
        ready = await store.episodes.ready([owner.id])
        found = await store.programmes.by_ids([owner.id, uuid4()])

    assert [item.episode.number for item in ready[owner.id]] == [1, 2]
    assert [item.tracks for item in ready[owner.id]] == [(), (track,)]
    assert [item.id for item in found] == [owner.id]


async def test_a_lost_race_is_a_conflict(store: SqlStore) -> None:
    async with store:
        await store.programmes.add(programme())
        await store.commit()

    with pytest.raises(ConcurrentChangeError):
        async with store:
            await store.programmes.add(programme())
