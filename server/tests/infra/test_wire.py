import json
from pathlib import Path
from typing import Any
from uuid import UUID

import jsonschema
import pytest

from app.infra.wire import InvalidMessageError, parse_aired

CONTRACTS = Path(__file__).parents[3] / "docs/contracts"
SCHEMA: dict[str, Any] = json.loads((CONTRACTS / "aired.v1.schema.json").read_text())
EXAMPLE: dict[str, Any] = json.loads((CONTRACTS / "examples/aired.v1.json").read_text())


def agrees(body: object) -> tuple[bool, bool]:
    """Report whether the schema and the model accept a body."""
    validator = jsonschema.Draft202012Validator(
        SCHEMA,
        format_checker=jsonschema.Draft202012Validator.FORMAT_CHECKER,
    )
    try:
        parse_aired(json.dumps(body).encode())
    except InvalidMessageError:
        return validator.is_valid(body), False
    return validator.is_valid(body), True


@pytest.mark.parametrize(
    "changes",
    [
        {},
        {"airing_id": None, "track_key": None},
        {"title": "", "artist": ""},
        {"track_key": "k" * 255},
    ],
)
def test_the_model_accepts_what_the_schema_accepts(changes: dict[str, object]) -> None:
    assert agrees(EXAMPLE | changes) == (True, True)


@pytest.mark.parametrize(
    "body",
    [
        *({key: value for key, value in EXAMPLE.items() if key != gone} for gone in EXAMPLE),
        *(
            EXAMPLE | change
            for change in (
                {"schema": 2},
                {"id": "1"},
                {"id": None},
                {"channel_id": 0},
                {"channel_id": "1"},
                {"channel_id": True},
                {"airing_id": "x"},
                {"track_key": "k" * 256},
                {"title": None},
                {"artist": 1},
                {"extra": 1},
            )
        ),
        [],
    ],
)
def test_the_model_refuses_what_the_schema_refuses(body: object) -> None:
    valid, accepted = agrees(body)

    assert not accepted
    # Formats are checked only where the validator has a checker for them.
    assert not valid or (isinstance(body, dict) and body["id"] == "1")


@pytest.mark.parametrize(
    "changes",
    [
        {"started_at": "2027-01-04 10:00:00"},
        {"started_at": "2027-01-04T10:00:00+03:00"},
        {"started_at": "2027-13-04T10:00:00Z"},
        {"title": "a\x00b"},
        {"channel_id": 2**31},
    ],
)
def test_what_breaks_the_description_or_cannot_be_stored_is_refused(
    changes: dict[str, object],
) -> None:
    with pytest.raises(InvalidMessageError):
        parse_aired(json.dumps(EXAMPLE | changes).encode())


def test_the_play_carries_the_message() -> None:
    play = parse_aired(json.dumps(EXAMPLE).encode())

    assert play.id == UUID(EXAMPLE["id"])
    assert play.started_at.utcoffset() is not None
    assert (play.title, play.artist) == (EXAMPLE["title"], EXAMPLE["artist"])
