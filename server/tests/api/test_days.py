import json
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any, Final
from uuid import UUID, uuid4

import psycopg
import pytest
from fastapi.testclient import TestClient
from jsonschema import Draft202012Validator, FormatChecker

from app.config import Settings
from app.main import create_app
from tests import postgres
from tests.api.conftest import API, FakeClock, Json, MakeEpisode, MakeProgramme, call

CONTRACTS: Final[Path] = Path(__file__).parents[3] / "docs" / "contracts"
MONDAY: Final[str] = "2027-01-04"
TUESDAY: Final[str] = "2027-01-05"
DAY: Final[str] = f"/channels/1/days/{TUESDAY}"
QUARTER: Final[int] = 360

# Fills a slot of six hours.
LONG: Final[list[str]] = ["spotify:trk3"] * 76

type Outbox = Callable[[], list[Json]]


@pytest.fixture
def channel(editor: TestClient) -> Json:
    body = {"title": "One", "color": "blue", "tags": ["a"]}
    created: Json = call(editor, "POST", "/channels", 201, json=body)
    return created


@pytest.fixture
def outbox(database_url: str) -> Outbox:
    """Return the messages about days, checked against the contract."""

    def read() -> list[Json]:
        with psycopg.connect(postgres.libpq_url(database_url)) as connection:
            rows = connection.execute(
                "SELECT exchange, routing_key, payload FROM outbox ORDER BY id"
            ).fetchall()
        for exchange, key, payload in rows:
            assert exchange == "uyecast"
            check(key.partition(".")[0], payload)
            assert key in {"channels", f"day.{payload.get('channel_id')}"}
        return [payload for _, key, payload in rows if key != "channels"]

    return read


def check(kind: str, payload: Json) -> None:
    name = "day" if kind == "day" else "channels"
    schema = json.loads((CONTRACTS / f"{name}.v1.schema.json").read_text())
    Draft202012Validator(schema, format_checker=FormatChecker()).validate(payload)


def make_ready(editor: TestClient, episode: Json) -> Json:
    body = {
        "version": episode["version"],
        "number": episode["number"],
        "title": episode["title"],
        "status": "ready",
    }
    ready: Json = call(editor, "PUT", f"/episodes/{episode['id']}", json=body)
    return ready


@pytest.fixture
def show(
    editor: TestClient,
    channel: Json,
    make_programme: MakeProgramme,
    make_episode: MakeEpisode,
) -> Json:
    """A programme of six hours with two ready episodes; it fills every weekday."""
    programme = make_programme(duration_minutes=QUARTER, start_mode="hard")
    ready = [make_ready(editor, make_episode(programme, *LONG, title=t)) for t in ("One", "Two")]
    set_rules(editor, programme, 0)
    return programme | {"episodes": ready}


def set_rules(editor: TestClient, programme: Json, version: int, windows: int = 4) -> None:
    body = {
        "version": version,
        "windows": [
            {
                "start_minute": number * QUARTER,
                "end_minute": (number + 1) * QUARTER,
                "options": [{"programme_id": programme["id"], "weight": 100, "pick": "in_order"}],
            }
            for number in range(windows)
        ],
    }
    for weekday in range(7):
        call(editor, "PUT", f"/channels/1/weekdays/{weekday}", json=body)


@pytest.fixture
def day(editor: TestClient, show: Json) -> Json:
    built: Json = call(editor, "POST", DAY, 201)
    return built


def episode_numbers(day: Json) -> list[int]:
    return [airing["episode_number"] for airing in day["airings"]]


def starts(day: Json) -> list[int]:
    return [airing["start_minute"] for airing in day["airings"]]


def spans(items: list[Json]) -> list[tuple[Any, ...]]:
    return [(i["start_minute"], i["end_minute"], i["reason"], i["blocking"]) for i in items]


def at(day: Json, index: int) -> str:
    return f"{DAY}/airings/{day['airings'][index]['id']}"


def test_a_full_day_is_built_and_sent(
    editor: TestClient,
    show: Json,
    day: Json,
    outbox: Outbox,
) -> None:
    assert (day["status"], day["version"], day["sent_version"]) == ("ready", 1, 1)
    assert (day["holes"], day["warnings"], day["editable_from"]) == ([], [], 0)
    assert (episode_numbers(day), starts(day)) == ([1, 2, 1, 2], [0, 360, 720, 1080])
    assert day["airings"][0] | {"id": "x"} == {
        "id": "x",
        "start_minute": 0,
        "end_minute": 360,
        "start_mode": "hard",
        "programme_id": show["id"],
        "programme_title": "Night Shift",
        "programme_slug": "night-shift",
        "color": "#112233",
        "cover_id": None,
        "episode_id": show["episodes"][0]["id"],
        "episode_number": 1,
        "episode_title": "One",
        "manual": False,
        "locked": False,
        "outdated": False,
        "track_count": 76,
        "slot_ms": 21_600_000,
        "total_ms": 21_660_000,
        "effective_ms": 21_660_000,
        "fit": "ok",
    }

    [message] = outbox()
    assert (message["date"], message["version"], message["slug"]) == (TUESDAY, 1, "one")
    first, *_, last = message["airings"]
    assert first["id"] == day["airings"][0]["id"]
    assert (first["starts_at"], last["ends_at"]) == ("2027-01-05T00:00:00Z", "2027-01-06T00:00:00Z")
    assert first["programme"] == {"title": "Night Shift", "slug": "night-shift"}
    assert first["episode"] == {"number": 1, "title": "One"}
    assert (len(first["tracks"]), first["tracks"][0]["duration_ms"]) == (76, 285_000)
    assert call(editor, "POST", DAY, 409)["code"] == "day_exists"


def test_a_built_day_keeps_its_copy(editor: TestClient, show: Json, day: Json) -> None:
    first, second = show["episodes"]
    changed = {"version": first["version"], "number": 1, "title": "New", "status": "ready"}
    call(editor, "PUT", f"/episodes/{first['id']}", json=changed)
    call(editor, "DELETE", f"/episodes/{second['id']}?version={second['version']}", 204)
    call(editor, "POST", f"/programmes/{show['id']}/archive")
    set_rules(editor, show, 1, windows=0)

    kept = call(editor, "GET", DAY)

    assert (kept["status"], kept["version"]) == ("ready", 1)
    assert [a["episode_title"] for a in kept["airings"]] == ["One", "Two", "One", "Two"]
    assert [a["outdated"] for a in kept["airings"]] == [True, False, True, False]
    assert kept["airings"][1]["episode_id"] is None
    detail = call(editor, "GET", at(kept, 1))
    assert (len(detail["tracks"]), detail["day_version"]) == (76, 1)
    assert detail["tracks"][0]["title"] == "Группа крови"
    assert detail["repeats"][0]["positions"][:2] == [1, 2]
    gone = call(editor, "POST", f"{at(kept, 1)}/refresh", 409, json={"version": 1})
    assert gone["code"] == "episode_deleted"
    assert call(editor, "GET", f"{DAY}/airings/{uuid4()}", 404)["code"] == "airing_not_found"

    fresh = call(editor, "POST", f"{at(kept, 0)}/refresh", json={"version": 1})
    assert [a["episode_title"] for a in fresh["airings"]] == ["New", "Two", "One", "Two"]
    assert [a["outdated"] for a in fresh["airings"]] == [False, False, True, False]
    assert fresh["airings"][0]["manual"] is False


def test_a_deleted_programme_leaves_its_copy(editor: TestClient, show: Json, day: Json) -> None:
    set_rules(editor, show, 1, windows=0)
    for episode in show["episodes"]:
        call(editor, "DELETE", f"/episodes/{episode['id']}?version={episode['version']}", 204)
    call(editor, "DELETE", f"/programmes/{show['id']}?version=1", 204)

    airing = call(editor, "GET", DAY)["airings"][0]

    assert (airing["programme_id"], airing["programme_title"]) == (None, "Night Shift")


def test_a_hole_keeps_the_day_from_the_radio(
    editor: TestClient,
    show: Json,
    day: Json,
    outbox: Outbox,
) -> None:
    holed = call(editor, "DELETE", f"{at(day, 1)}?version=1")

    assert (holed["status"], holed["version"], holed["sent_version"]) == ("incomplete", 2, 1)
    assert spans(holed["holes"]) == [(360, 720, "removed", True)]
    assert len(outbox()) == 1
    stale = call(editor, "DELETE", f"{at(day, 2)}?version=1", 409)
    assert stale["code"] == "stale_version"

    new = {"version": 2, "episode_id": show["episodes"][0]["id"], "start_minute": 360}
    full = call(editor, "POST", f"{DAY}/airings", 201, json=new)

    assert (full["status"], full["version"], full["sent_version"]) == ("ready", 3, 3)
    assert episode_numbers(full) == [1, 1, 1, 2]
    assert [a["manual"] for a in full["airings"]] == [False, True, False, False]
    assert [message["version"] for message in outbox()] == [1, 3]


def test_an_insertion_names_what_it_replaces(editor: TestClient, show: Json, day: Json) -> None:
    ids = [airing["id"] for airing in day["airings"]]
    new = {"version": 1, "episode_id": show["episodes"][1]["id"], "start_minute": 300}
    path = f"{DAY}/airings"

    refused = call(editor, "POST", path, 409, json=new | {"replaces": ids[:1]})
    assert refused["code"] == "airings_overlap"
    assert refused["errors"] == [{"airing_id": ids[1], "start_minute": 360, "end_minute": 720}]
    long = new | {"start_minute": 1200, "replaces": ids}
    assert call(editor, "POST", path, 422, json=long)["code"] == "airing_bounds"

    placed = call(editor, "POST", path, 201, json=new | {"replaces": ids})
    assert starts(placed) == [300, 720, 1080]
    assert spans(placed["holes"]) == [(0, 300, "removed", True), (660, 720, "removed", True)]
    short = {"version": 2, "start_minute": 660, "end_minute": 720}
    filled = call(editor, "POST", path, 201, json=new | short)
    assert [(a["slot_ms"], a["fit"]) for a in filled["airings"]][1] == (3_600_000, "ok")


def test_only_ready_episodes_of_active_programmes_air(
    editor: TestClient,
    show: Json,
    day: Json,
    make_episode: MakeEpisode,
) -> None:
    draft = make_episode(show)
    path = f"{at(day, 0)}/episode"

    def refusal(episode_id: str, status: int = 409) -> str:
        body = {"version": 1, "episode_id": episode_id}
        return str(call(editor, "PUT", path, status, json=body)["code"])

    assert refusal(draft["id"]) == "episode_is_draft"
    assert refusal(str(uuid4()), 404) == "episode_not_found"
    call(editor, "POST", f"/programmes/{show['id']}/archive")
    assert refusal(show["episodes"][1]["id"]) == "programme_archived"


def test_another_episode_takes_the_slot(
    editor: TestClient,
    show: Json,
    day: Json,
    make_programme: MakeProgramme,
    make_episode: MakeEpisode,
) -> None:
    brief = make_programme(title="Brief", duration_minutes=5)
    small = make_ready(editor, make_episode(brief, "spotify:trk3"))
    soft = {"version": 1, "start_minute": 0, "end_minute": 360, "start_mode": "soft"}
    call(editor, "PUT", at(day, 0), json=soft)

    body = {"version": 2, "episode_id": show["episodes"][1]["id"]}
    same = call(editor, "PUT", f"{at(day, 0)}/episode", json=body)
    airing = same["airings"][0]
    assert (airing["id"], airing["episode_number"]) == (day["airings"][0]["id"], 2)
    assert (airing["start_mode"], airing["manual"], same["status"]) == ("soft", True, "ready")

    body = {"version": 3, "episode_id": small["id"]}
    other = call(editor, "PUT", f"{at(day, 1)}/episode", json=body)
    airing = other["airings"][1]
    assert (airing["programme_title"], airing["end_minute"], airing["fit"]) == (
        "Brief",
        720,
        "too_short",
    )
    assert airing["start_mode"] == "soft"
    assert (other["status"], other["sent_version"]) == ("incomplete", 3)
    assert other["warnings"] == [
        {"code": "too_short", "airing_id": airing["id"], "start_minute": 360, "blocking": True}
    ]


def test_slots_are_moved_and_stretched(editor: TestClient, show: Json, day: Json) -> None:
    def slot(index: int, start: int, end: int, version: int, status: int = 200) -> Json:
        body = {"version": version, "start_minute": start, "end_minute": end, "start_mode": "hard"}
        result: Json = call(editor, "PUT", at(day, index), status, json=body)
        return result

    assert slot(0, 0, 370, 1, 409)["code"] == "airings_overlap"
    assert slot(0, 60, 60, 1, 422)["code"] == "airing_bounds"
    shorter = slot(0, 0, 300, 1)
    assert spans(shorter["holes"]) == [(300, 360, "removed", True)]
    # 361 minutes of tracks may be five minutes short, not an hour.
    longer = slot(1, 300, 720, 2)
    assert (longer["airings"][1]["fit"], longer["status"]) == ("too_short", "incomplete")
    noisy = slot(1, 355, 720, 3)
    assert noisy["airings"][1]["fit"] == "short_with_noise"
    assert noisy["warnings"] == []
    full = slot(0, 0, 355, 4)
    assert (full["status"], full["sent_version"], full["holes"]) == ("ready", 5, [])


def test_a_crossfade_shortens_an_airing_but_never_blocks(
    editor: TestClient,
    show: Json,
    day: Json,
    outbox: Outbox,
) -> None:
    def fade(seconds: int, version: int) -> Json:
        body = {"title": "One", "color": "blue", "crossfade_seconds": seconds, "version": version}
        call(editor, "PUT", "/channels/1", json=body)
        found: Json = call(editor, "GET", DAY)
        return found

    # 75 transitions; the tracks are a minute longer than the slot.
    noisy = fade(4, 1)
    assert (noisy["airings"][0]["effective_ms"], noisy["airings"][0]["fit"]) == (
        21_360_000,
        "short_with_noise",
    )
    assert noisy["warnings"] == []

    short = fade(10, 2)
    airing = short["airings"][0]
    assert (airing["total_ms"], airing["effective_ms"]) == (21_660_000, 20_910_000)
    assert (airing["fit"], short["status"], short["holes"]) == ("too_short", "ready", [])
    assert short["warnings"][0] == {
        "code": "short_with_crossfade",
        "airing_id": airing["id"],
        "start_minute": 0,
        "blocking": False,
    }
    rebuilt = call(editor, "POST", f"{DAY}/rebuild", json={"version": 1})
    assert (rebuilt["status"], len(rebuilt["warnings"])) == ("ready", 4)
    assert [message["version"] for message in outbox()] == [1, 2]


def test_a_swap_shifts_what_is_between(editor: TestClient, show: Json, day: Json) -> None:
    ids = [airing["id"] for airing in day["airings"]]
    path = f"{at(day, 2)}/swap"

    near = call(editor, "POST", path, json={"version": 1, "with_airing_id": ids[1]})
    assert [a["id"] for a in near["airings"]] == [ids[0], ids[2], ids[1], ids[3]]
    assert (starts(near), near["status"]) == (starts(day), "ready")
    assert [a["manual"] for a in near["airings"]] == [False, True, True, False]

    body = {"version": 2, "start_minute": 1080, "end_minute": 1200, "start_mode": "soft"}
    call(editor, "PUT", at(day, 3), json=body)
    far = call(editor, "POST", f"{at(day, 0)}/swap", json={"version": 3, "with_airing_id": ids[3]})
    assert [(a["id"], a["start_minute"], a["end_minute"]) for a in far["airings"]] == [
        (ids[3], 0, 120),
        (ids[2], 120, 480),
        (ids[1], 480, 840),
        (ids[0], 840, 1200),
    ]
    same = call(editor, "POST", f"{at(day, 0)}/swap", json={"version": 4, "with_airing_id": ids[0]})
    assert same["airings"] == far["airings"]


def test_the_tracks_of_one_airing(editor: TestClient, show: Json, day: Json) -> None:
    path = f"{at(day, 0)}/tracks"

    def change(keys: list[str], version: int, status: int = 200) -> Json:
        result: Json = call(editor, "PUT", path, status, json={"version": version, "keys": keys})
        return result

    unknown = change(["spotify:none"], 1, 422)
    assert unknown["errors"] == [{"key": "spotify:none"}]
    changed = change(["spotify:trk1", *LONG], 1)
    assert (changed["airings"][0]["track_count"], changed["status"]) == (77, "ready")
    assert change(LONG, 1, 409)["code"] == "stale_version"
    assert [w["code"] for w in change(["spotify:trk5", *LONG], 2)["warnings"]] == [
        "unknown_durations"
    ]
    assert [w["code"] for w in change([], 3)["warnings"]] == ["no_tracks"]
    episode = call(editor, "GET", f"/episodes/{show['episodes'][0]['id']}")
    assert (len(episode["tracks"]), episode["version"]) == (76, show["episodes"][0]["version"])

    back = call(editor, "POST", f"{at(day, 0)}/refresh", json={"version": 4})
    assert (back["airings"][0]["track_count"], back["status"]) == (76, "ready")


def test_a_rebuild_keeps_manual_airings_unless_told(
    editor: TestClient,
    show: Json,
    day: Json,
) -> None:
    body = {"version": 1, "episode_id": show["episodes"][1]["id"]}
    changed = call(editor, "PUT", f"{at(day, 0)}/episode", json=body)

    rebuilt = call(editor, "POST", f"{DAY}/rebuild", json={"version": 2})
    assert rebuilt["airings"][0] == changed["airings"][0]
    assert episode_numbers(rebuilt) == [2, 1, 2, 1]
    assert rebuilt["seed"] != day["seed"]
    fresh = call(editor, "POST", f"{DAY}/rebuild", json={"version": 3, "keep_manual": False})
    assert episode_numbers(fresh) == [1, 2, 1, 2]
    assert {a["id"] for a in fresh["airings"]}.isdisjoint(a["id"] for a in rebuilt["airings"])


def test_a_day_without_rules_or_episodes(
    editor: TestClient,
    channel: Json,
    make_programme: MakeProgramme,
    outbox: Outbox,
) -> None:
    empty = call(editor, "POST", DAY, 201)
    assert (empty["status"], empty["sent_version"]) == ("incomplete", None)
    assert spans(empty["holes"]) == [(0, 1440, "uncovered", True)]

    set_rules(editor, make_programme(duration_minutes=QUARTER), 0, windows=2)
    unfilled = call(editor, "POST", f"{DAY}/rebuild", json={"version": 1})
    assert spans(unfilled["holes"]) == [
        (0, 360, "no_episode", True),
        (360, 720, "no_episode", True),
        (720, 1440, "uncovered", True),
    ]
    assert outbox() == []


def test_today_is_locked_up_to_the_next_minute(
    editor: TestClient,
    show: Json,
    clock: FakeClock,
    outbox: Outbox,
) -> None:
    path = f"/channels/1/days/{MONDAY}"
    clock.now = datetime(2027, 1, 4, 8, tzinfo=UTC)
    late = call(editor, "POST", path, 201)

    # The windows that had begun stay empty; the rest goes on air.
    assert spans(late["holes"]) == [(0, 360, "missed", False), (360, 720, "missed", False)]
    assert (starts(late), late["status"], late["editable_from"]) == ([720, 1080], "ready", 482)
    assert [a["starts_at"] for a in outbox()[0]["airings"]] == [
        "2027-01-04T12:00:00Z",
        "2027-01-04T18:00:00Z",
    ]

    noon = f"{path}/airings/{late['airings'][0]['id']}"
    evening = f"{path}/airings/{late['airings'][1]['id']}"
    slot = {"version": 1, "start_minute": 480, "end_minute": 720, "start_mode": "soft"}
    assert call(editor, "PUT", noon, 409, json=slot)["code"] == "airing_locked"
    clock.now = datetime(2027, 1, 4, 11, 59, tzinfo=UTC)
    assert call(editor, "GET", path)["airings"][0]["locked"] is True
    for method, target, body in (
        ("DELETE", f"{noon}?version=1", None),
        ("PUT", noon, slot | {"start_minute": 720}),
        ("PUT", f"{noon}/episode", {"version": 1, "episode_id": show["episodes"][0]["id"]}),
        ("PUT", f"{noon}/tracks", {"version": 1, "keys": LONG}),
        ("POST", f"{noon}/refresh", {"version": 1}),
        ("POST", f"{evening}/swap", {"version": 1, "with_airing_id": late["airings"][0]["id"]}),
        (
            "POST",
            f"{path}/airings",
            {
                "version": 1,
                "episode_id": show["episodes"][0]["id"],
                "start_minute": 1000,
                "replaces": [airing["id"] for airing in late["airings"]],
            },
        ),
    ):
        assert call(editor, method, target, 409, json=body)["code"] == "airing_locked", target

    rebuilt = call(editor, "POST", f"{path}/rebuild", json={"version": 1, "keep_manual": False})
    assert rebuilt["airings"][0]["id"] == late["airings"][0]["id"]
    assert rebuilt["airings"][1]["id"] != late["airings"][1]["id"]
    assert (rebuilt["status"], rebuilt["sent_version"]) == ("ready", 2)


def test_a_hole_that_has_passed_stops_blocking(
    editor: TestClient,
    show: Json,
    day: Json,
    clock: FakeClock,
    outbox: Outbox,
) -> None:
    call(editor, "DELETE", f"{at(day, 0)}?version=1")
    assert call(editor, "POST", "/days/send") == {"messages": 1}
    clock.now = datetime(2027, 1, 5, 6, tzinfo=UTC)

    assert spans(call(editor, "GET", DAY)["holes"]) == [(0, 360, "removed", False)]
    assert call(editor, "GET", DAY)["status"] == "incomplete"
    assert call(editor, "POST", "/days/send") == {"messages": 2}
    assert call(editor, "GET", DAY)["sent_version"] == 2
    assert [m["version"] for m in outbox()] == [1, 2]
    assert len(outbox()[-1]["airings"]) == 3


def test_days_that_are_over(
    editor: TestClient,
    show: Json,
    day: Json,
    clock: FakeClock,
) -> None:
    clock.now = datetime(2027, 1, 6, tzinfo=UTC)

    for method, path, body in (
        ("DELETE", f"{at(day, 3)}?version=1", None),
        ("POST", f"{DAY}/rebuild", {"version": 1}),
    ):
        assert call(editor, method, path, 409, json=body)["code"] == "day_read_only"
    assert all(airing["locked"] for airing in call(editor, "GET", DAY)["airings"])


def test_where_days_can_be_built(editor: TestClient, show: Json, clock: FakeClock) -> None:
    def path(days: int, channel: int = 1) -> str:
        return f"/channels/{channel}/days/{date(2027, 1, 4) + timedelta(days=days)}"

    for days in (-1, 15):
        assert call(editor, "POST", path(days), 422)["code"] == "day_out_of_range"
    call(editor, "POST", path(14), 201)
    assert call(editor, "POST", path(1, 9), 404)["code"] == "channel_not_found"
    assert call(editor, "GET", path(1), 404)["code"] == "day_not_found"
    assert call(editor, "POST", f"{path(1)}/rebuild", 404, json={"version": 1})
    call(editor, "POST", "/channels", 201, json={"title": "Two", "color": "red"})
    call(editor, "POST", "/channels/1/archive")
    assert call(editor, "POST", path(1), 409)["code"] == "channel_archived"
    rebuild = call(editor, "POST", f"{path(14)}/rebuild", 409, json={"version": 1})
    assert rebuild["code"] == "channel_archived"


def test_the_main_screen_and_the_calendar(
    editor: TestClient,
    show: Json,
    day: Json,
    clock: FakeClock,
) -> None:
    call(editor, "POST", "/channels", 201, json={"title": "Two", "color": "red"})
    call(editor, "POST", f"/channels/2/days/{TUESDAY}", 201)

    screen = call(editor, "GET", f"/days/{TUESDAY}")
    assert (screen["date"], screen["now"]) == (TUESDAY, "2027-01-04T08:00:00Z")
    assert [item["channel"]["slug"] for item in screen["channels"]] == ["one", "two"]
    assert screen["channels"][0]["day"] == day
    empty = call(editor, "GET", f"/days/{MONDAY}")
    assert [item["day"] for item in empty["channels"]] == [None, None]

    # An archived channel stays in the dates it has days for.
    call(editor, "POST", "/channels/2/archive")
    assert len(call(editor, "GET", f"/days/{TUESDAY}")["channels"]) == 2
    assert len(call(editor, "GET", f"/days/{MONDAY}")["channels"]) == 1

    listed = call(editor, "GET", f"/days?since={MONDAY}&until=2027-02-04")["items"]
    assert listed == [
        {"channel_id": 1, "date": TUESDAY, "status": "ready", "version": 1, "sent_version": 1},
        {
            "channel_id": 2,
            "date": TUESDAY,
            "status": "incomplete",
            "version": 1,
            "sent_version": None,
        },
    ]
    for until in ("2027-01-03", "2029-01-01"):
        refused = call(editor, "GET", f"/days?since={MONDAY}&until={until}", 422)
        assert refused["code"] == "date_range"


def test_channel_changes_are_sent(editor: TestClient, channel: Json, database_url: str) -> None:
    call(editor, "POST", "/channels", 201, json={"title": "Two", "color": "red"})
    body = {"title": "One", "color": "red", "version": 1, "crossfade_seconds": 4}
    call(editor, "PUT", "/channels/1", json=body)
    for action in ("archive", "archive", "unarchive"):
        call(editor, "POST", f"/channels/2/{action}")
    assert call(editor, "POST", "/days/send") == {"messages": 1}

    with psycopg.connect(postgres.libpq_url(database_url)) as connection:
        rows = connection.execute("SELECT routing_key, payload FROM outbox ORDER BY id").fetchall()

    assert {key for key, _ in rows} == {"channels"}
    payloads = [payload for _, payload in rows]
    for payload in payloads:
        check("channels", payload)
    # Every change raises the version; sending again repeats it.
    assert [payload["version"] for payload in payloads] == [1, 2, 3, 4, 5, 5]
    assert [len(payload["channels"]) for payload in payloads] == [1, 2, 2, 1, 2, 2]
    assert payloads[2]["channels"][0] == {
        "id": 1,
        "slug": "one",
        "color": "red",
        "crossfade": True,
        "tags": [],
    }


def test_tomorrow_is_measured(
    editor: TestClient,
    show: Json,
    clock: FakeClock,
) -> None:
    call(editor, "POST", "/channels", 201, json={"title": "Two", "color": "red"})

    def measured() -> list[str]:
        text = editor.get("/metrics").text
        return sorted(line for line in text.splitlines() if line.startswith("uyecast_tomorrow"))

    def expected(one: float, two: float) -> list[str]:
        return [
            f'uyecast_tomorrow_ready{{channel="one"}} {one}',
            f'uyecast_tomorrow_ready{{channel="two"}} {two}',
        ]

    assert measured() == expected(0.0, 0.0)
    call(editor, "POST", DAY, 201)
    call(editor, "POST", f"/channels/2/days/{TUESDAY}", 201)
    assert measured() == expected(1.0, 0.0)
    clock.now += timedelta(days=1)
    assert measured() == expected(0.0, 0.0)
    call(editor, "POST", "/channels/2/archive")
    assert measured() == expected(0.0, 0.0)[:1]


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", f"/days/{TUESDAY}"),
        ("GET", f"/days?since={MONDAY}&until={TUESDAY}"),
        ("POST", "/days/send"),
        ("POST", DAY),
        ("DELETE", f"{DAY}/airings/{UUID(int=0)}?version=1"),
    ],
)
def test_a_login_is_required(editor_settings: Settings, method: str, path: str) -> None:
    with TestClient(create_app(editor_settings), base_url="http://localhost") as client:
        assert client.request(method, f"{API}{path}").status_code == 401
