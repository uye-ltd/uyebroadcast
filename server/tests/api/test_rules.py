from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from tests.api.conftest import Json, MakeEpisode, MakeProgramme, call

MONDAY = "2027-01-04"
BASE = "/channels/1"


@pytest.fixture
def channel(editor: TestClient) -> Json:
    body = {"title": "One", "color": "blue"}
    created: Json = call(editor, "POST", "/channels", 201, json=body)
    return created


def window(start: int, *programmes: tuple[Json, int], end: int | None = None) -> Json:
    options = [
        {"programme_id": programme["id"], "weight": weight, "pick": "in_order"}
        for programme, weight in programmes
    ]
    return {"start_minute": start, "end_minute": end or start + 10, "options": options}


def monday(editor: TestClient, version: int, *windows: Json, status: int = 200) -> Json:
    body = {"version": version, "windows": list(windows)}
    result: Json = call(editor, "PUT", f"{BASE}/weekdays/0", status, json=body)
    return result


def test_an_empty_template(editor: TestClient, channel: Json) -> None:
    rules = call(editor, "GET", f"{BASE}/rules")

    assert [day["weekday"] for day in rules["weekdays"]] == list(range(7))
    assert rules["dates"] == []
    assert rules["weekdays"][0] == {
        "weekday": 0,
        "date": None,
        "version": 0,
        "windows": [],
        "gaps": [{"start_minute": 0, "end_minute": 1440}],
        "warnings": [],
    }
    assert call(editor, "GET", "/channels/9/rules", 404)


def test_a_day_is_replaced_at_once(
    editor: TestClient,
    channel: Json,
    make_programme: MakeProgramme,
    make_episode: MakeEpisode,
) -> None:
    ready = make_programme(duration_minutes=10)
    empty = make_programme(title="Empty")
    episode = make_episode(ready, "spotify:trk1", "spotify:trk3")
    change = {"version": 2, "number": 1, "status": "ready"}
    call(editor, "PUT", f"/episodes/{episode['id']}", json=change)
    call(editor, "POST", f"/programmes/{empty['id']}/archive")

    day = monday(editor, 0, window(20, (ready, 70), (empty, 30)), window(0, (ready, 100)))

    assert day["version"] == 1
    assert [w["start_minute"] for w in day["windows"]] == [0, 20]
    assert day["windows"][1]["options"][0] == {
        "programme_id": ready["id"],
        "weight": 70,
        "pick": "in_order",
        "rest_days": 0,
    }
    assert day["gaps"] == [
        {"start_minute": 10, "end_minute": 20},
        {"start_minute": 30, "end_minute": 1440},
    ]
    assert day["warnings"] == [
        {"code": code, "programme_id": empty["id"], "start_minute": 20}
        for code in ("programme_archived", "no_ready_episodes")
    ]
    assert call(editor, "GET", f"{BASE}/rules")["weekdays"][0] == day
    assert monday(editor, 0, status=409)["code"] == "stale_version"
    assert monday(editor, 1)["windows"] == []


@pytest.mark.parametrize(
    ("windows", "code"),
    [
        ([(0, None, 100), (9, None, 100)], "windows_overlap"),
        ([(10, 10, 100)], None),
        ([(20, 10, 100)], "window_bounds"),
        ([(0, None, 99)], "weights_not_100"),
        ([(0, 20, 100)], "window_length_mismatch"),
    ],
)
def test_refused_windows(
    editor: TestClient,
    channel: Json,
    make_programme: MakeProgramme,
    windows: list[tuple[int, int | None, int]],
    code: str | None,
) -> None:
    programme = make_programme()
    body = [window(start, (programme, weight), end=end) for start, end, weight in windows]

    refused = monday(editor, 0, *body, status=422)

    assert code is None or refused["code"] == code


def test_refused_options(
    editor: TestClient,
    channel: Json,
    make_programme: MakeProgramme,
) -> None:
    programme = make_programme()
    twice = window(0, (programme, 50), (programme, 50))
    unknown = window(0, ({"id": str(uuid4())}, 100))

    assert monday(editor, 0, twice, status=422)["code"] == "duplicate_programme"
    assert monday(editor, 0, unknown, status=422)["code"] == "unknown_programme"


def test_a_programme_in_use(
    editor: TestClient,
    channel: Json,
    make_programme: MakeProgramme,
) -> None:
    programme = make_programme()
    monday(editor, 0, window(0, (programme, 100)))
    path = f"/programmes/{programme['id']}"
    body = {"title": "Night Shift", "color": "#112233", "version": 1}

    locked = call(editor, "PUT", path, 409, json=body | {"duration_minutes": 11})
    assert locked["code"] == "programme_duration_locked"
    assert call(editor, "PUT", path, json=body | {"duration_minutes": 10})["version"] == 2
    assert call(editor, "DELETE", f"{path}?version=2", 409)["code"] == "programme_in_use"
    monday(editor, 1)
    call(editor, "DELETE", f"{path}?version=2", 204)


def test_a_weekday_is_copied(
    editor: TestClient,
    channel: Json,
    make_programme: MakeProgramme,
) -> None:
    source = monday(editor, 0, window(0, (make_programme(), 100)))
    path = f"{BASE}/weekdays/0/copy"
    targets = [{"weekday": number, "version": 0} for number in (0, 2, 6)]

    stale = {"version": 0, "targets": targets}
    assert call(editor, "POST", path, 409, json=stale)["code"] == "stale_version"
    partly = {"version": 1, "targets": [targets[1], {"weekday": 3, "version": 5}]}
    assert call(editor, "POST", path, 409, json=partly)["code"] == "stale_version"
    assert call(editor, "GET", f"{BASE}/rules")["weekdays"][2]["windows"] == []
    copied = call(editor, "POST", path, json={"version": 1, "targets": targets})["weekdays"]

    assert [day["version"] for day in copied] == [1, 0, 1, 0, 0, 0, 1]
    assert copied[2]["windows"] == copied[6]["windows"] == source["windows"]


def test_special_dates(
    editor: TestClient,
    channel: Json,
    make_programme: MakeProgramme,
) -> None:
    programme = make_programme()
    template = monday(editor, 0, window(0, (programme, 100)))
    path = f"{BASE}/dates/{MONDAY}"
    body: Json = {"version": 1, "windows": []}

    assert call(editor, "PUT", path, 404, json=body)["code"] == "special_date_not_found"
    assert call(editor, "DELETE", f"{path}?version=1", 404)
    created = call(editor, "POST", path, 201, json={})
    assert (created["date"], created["weekday"], created["version"]) == (MONDAY, None, 1)
    assert created["windows"] == template["windows"]
    assert call(editor, "POST", path, 409, json={})["code"] == "special_date_exists"

    empty = call(editor, "POST", f"{BASE}/dates/2027-01-11", 201, json={"copy_template": False})
    assert empty["windows"] == []
    # A date whose weekday has no saved template starts empty.
    tuesday = call(editor, "POST", f"{BASE}/dates/2027-01-05", 201, json={})
    assert tuesday["windows"] == []

    assert call(editor, "PUT", path, json=body)["version"] == 2
    assert monday(editor, 1)["windows"] == []
    rules = call(editor, "GET", f"{BASE}/rules?since=2027-01-05")
    assert [day["date"] for day in rules["dates"]] == ["2027-01-05", "2027-01-11"]
    assert call(editor, "DELETE", f"{path}?version=1", 409)["code"] == "stale_version"
    call(editor, "DELETE", f"{path}?version=2", 204)
    assert [day["date"] for day in call(editor, "GET", f"{BASE}/rules")["dates"]] == [
        "2027-01-05",
        "2027-01-11",
    ]
