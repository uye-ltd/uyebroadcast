from datetime import UTC, datetime
from uuid import UUID, uuid4

import psycopg
from fastapi.testclient import TestClient

from app.infra.db import Database
from app.infra.repositories import SqlStore
from app.services.aired import Play, record_play
from tests import postgres
from tests.api.conftest import MakeEpisode, MakeProgramme, call


def play(
    hour: int,
    channel_id: int = 1,
    airing_id: UUID | None = None,
    track_key: str | None = None,
    day: int = 4,
) -> Play:
    started = datetime(2027, 1, day, hour, tzinfo=UTC)
    return Play(uuid4(), channel_id, started, airing_id, track_key, f"T{hour}", "A")


def record(client: TestClient, *plays: Play) -> None:
    async def write() -> None:
        database: Database = client.app_state["container"].database
        for item in plays:
            assert await record_play(SqlStore(database.sessions), item)
        assert not await record_play(SqlStore(database.sessions), plays[0])

    assert client.portal is not None
    client.portal.call(write)


def titles(client: TestClient, query: str) -> list[str]:
    return [item["title"] for item in call(client, "GET", f"/aired?{query}")["items"]]


def test_plays_are_listed_newest_first_with_filters_and_pages(editor: TestClient) -> None:
    record(
        editor,
        play(1),
        play(2, track_key="spotify:a"),
        play(3, channel_id=2),
        play(23, day=3),
        play(0, day=5),
    )

    assert titles(editor, "") == ["T0", "T3", "T2", "T1", "T23"]
    assert titles(editor, "channel_id=1&date=2027-01-04") == ["T2", "T1"]
    assert titles(editor, "since=2027-01-04") == ["T0", "T3", "T2", "T1"]
    assert titles(editor, "until=2027-01-03") == ["T23"]
    assert titles(editor, "until=9999-12-31&track_key=spotify:a") == ["T2"]

    first = call(editor, "GET", "/aired?limit=2")
    rest = call(editor, "GET", f"/aired?limit=3&cursor={first['next_cursor']}")
    assert [item["title"] for item in first["items"] + rest["items"]] == titles(editor, "")
    assert rest["next_cursor"] is None


def test_titles_come_from_a_known_airing(
    editor: TestClient,
    make_programme: MakeProgramme,
    make_episode: MakeEpisode,
    database_url: str,
) -> None:
    programme = make_programme()
    episode = make_episode(programme, title="Pilot")
    airing = uuid4()
    with psycopg.connect(postgres.libpq_url(database_url)) as connection:
        channel = call(editor, "POST", "/channels", 201, json={"title": "C", "color": "red"})
        day = uuid4()
        connection.execute(
            "INSERT INTO days VALUES (%s, %s, '2027-01-04', 'incomplete', 1, 1, now(), now(),"
            " 'x', NULL, '[]')",
            (day, channel["id"]),
        )
        connection.execute(
            "INSERT INTO airings VALUES (%s, %s, 0, 10, 'soft', %s, %s, 'Night Shift',"
            " 'night-shift', '#000000', NULL, %s, 'Pilot', 1, false)",
            (airing, day, programme["id"], episode["id"], episode["number"]),
        )
    record(editor, play(1, airing_id=airing), play(2, airing_id=uuid4()))

    unknown, known = call(editor, "GET", "/aired")["items"]

    assert (unknown["programme"], unknown["episode"]) == (None, None)
    assert known["programme"] == {"title": "Night Shift", "slug": "night-shift"}
    assert known["episode"] == {"number": episode["number"], "title": "Pilot"}


def test_bad_queries_are_refused(editor: TestClient, client: TestClient) -> None:
    for query in (
        "date=2027-01-04&since=2027-01-04",
        "since=2027-01-05&until=2027-01-04",
        "cursor=nonsense",
        "cursor=WyJ4IiwgInkiXQ==",
        "cursor=WyIyMDI3LTAxLTA0VDAwOjAwOjAwIiwgIjAwMDAwMDAwLTAwMDAtMDAwMC0wMDAwLTAwMDAwMDAwMDAwMCJd",
        "channel_id=0",
        "limit=101",
    ):
        call(editor, "GET", f"/aired?{query}", 422)
    assert client.get("/api/v1/aired").status_code == 401
