from datetime import date
from uuid import UUID, uuid4

import psycopg
import pytest
from alembic import command

from app.infra.db import Database, alembic_config
from app.infra.repositories import SqlStore
from app.services.channels import ChannelData
from app.services.programmes import Programme
from app.services.rules import DayRef, effective_rules
from app.services.windows import DayRules, Option, Window
from tests import postgres
from tests.conftest import DatabaseFactory

PROGRAMME = uuid4()
DAY = uuid4()


def test_the_migration_seeds_the_channels_of_uyeradio(create_database: DatabaseFactory) -> None:
    url = create_database()
    config = alembic_config(url)
    command.upgrade(config, "head")

    with psycopg.connect(postgres.libpq_url(url)) as connection:
        rows = connection.execute(
            "SELECT id, slug, color, crossfade_seconds, cardinality(tags) FROM channels ORDER BY id"
        ).fetchall()
        next_id = connection.execute("SELECT nextval('channels_id_seq')").fetchone()

    assert rows == [(1, "traumprinz", "blue", 10, 10), (2, "yurets", "red", 0, 18)]
    assert next_id == (3,)
    command.downgrade(config, "base")
    command.upgrade(config, "head")


def insert_window(connection: psycopg.Connection, start: int, end: int, weight: int) -> UUID:
    window_id = uuid4()
    connection.execute(
        "INSERT INTO windows (id, day_id, start_minute, end_minute) VALUES (%s, %s, %s, %s)",
        (window_id, DAY, start, end),
    )
    connection.execute(
        "INSERT INTO window_options VALUES (%s, %s, %s, %s, 'random', 0)",
        (window_id, PROGRAMME, end - start, weight),
    )
    return window_id


@pytest.fixture
def connection(database_url: str) -> psycopg.Connection:
    connection = psycopg.connect(postgres.libpq_url(database_url))
    connection.execute(
        "INSERT INTO programmes VALUES (%s, 'p', 'p', '', '#000000', NULL, 60, 'soft', 1, NULL)",
        (PROGRAMME,),
    )
    connection.execute(
        "INSERT INTO channels (title, slug, color, crossfade_seconds, tags, sort_order, version)"
        " VALUES ('c', 'c', 'red', 0, '{}', 0, 1)"
    )
    connection.execute(
        "INSERT INTO rule_days SELECT %s, id, 0, NULL, 1 FROM channels",
        (DAY,),
    )
    return connection


def rejected(connection: psycopg.Connection, *statements: str) -> str:
    """Run statements with immediate constraints and return the error's class name."""
    try:
        with connection.transaction():
            for statement in statements:
                connection.execute(statement.encode())
            connection.execute("SET CONSTRAINTS ALL IMMEDIATE")
    except psycopg.errors.IntegrityError as error:
        return type(error).__name__
    return ""


def test_the_database_keeps_the_rules(connection: psycopg.Connection) -> None:
    add = (
        "INSERT INTO windows (id, day_id, start_minute, end_minute)"  # noqa: S608  # test ids
        f" VALUES ('{uuid4()}', '{DAY}', {{}}, {{}})"
    )
    with connection:
        insert_window(connection, 0, 60, 100)

        assert rejected(connection, add.format(30, 90)) == "ExclusionViolation"
        assert rejected(connection, "UPDATE programmes SET duration_minutes = 30") == (
            "ForeignKeyViolation"
        )
        for statement in (
            "UPDATE window_options SET weight = 90",
            "DELETE FROM window_options",
            add.format(60, 120),
        ):
            assert rejected(connection, statement) == "CheckViolation"
        connection.execute("DELETE FROM windows")


async def test_a_date_follows_its_own_rules_or_the_weekday(database: Database) -> None:
    store = SqlStore(database.sessions)
    programme = Programme(uuid4(), "P", "p", "", "#000000", None, 60, "soft")
    window = Window(0, 60, (Option(programme.id, 100, "newest", 7),))
    monday = date(2027, 1, 4)

    async with store:
        await store.programmes.add(programme)
        channel = await store.channels.add(ChannelData("C", None, "red", 0, (), 0), "c")
        unsaved = await effective_rules(store.rules, channel.id, monday)
        template = DayRules(channel.id, 0, None, 1, (window,))
        await store.rules.save(template, {programme.id: 60})
        weekly = await effective_rules(store.rules, channel.id, monday)
        special = DayRules(channel.id, None, monday, 1)
        await store.rules.save(special, {})
        own = await effective_rules(store.rules, channel.id, monday)
        await store.rules.delete(DayRef(channel.id, on=monday))

    assert (unsaved.version, unsaved.windows) == (0, ())
    assert weekly == template
    assert own == special
