from datetime import datetime
from typing import Annotated, Final, Literal, final
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.services.aired import Play

# The largest value of a Postgres integer column.
MAX_CHANNEL_ID: Final[int] = 2**31 - 1

# RFC 3339 in UTC with a Z suffix, and the canonical form of a UUID.
INSTANT: Final[str] = r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$"
UUID_TEXT: Final[str] = r"^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$"

type UuidText = Annotated[str, Field(pattern=UUID_TEXT)]


class InvalidMessageError(Exception):
    """A message that does not follow the contract or cannot be stored."""


@final
class AiredMessage(BaseModel):
    """The body of `aired.v1.schema.json`."""

    model_config = ConfigDict(strict=True, extra="forbid")

    schema_version: Literal[1] = Field(alias="schema")
    id: UuidText
    channel_id: int = Field(ge=1)
    started_at: str = Field(pattern=INSTANT)
    airing_id: UuidText | None
    track_key: Annotated[str, Field(max_length=255)] | None
    title: str
    artist: str


def _storable(text: str | None) -> bool:
    if text is None:
        return True
    try:
        text.encode()
    except UnicodeEncodeError:
        return False
    return "\x00" not in text


def parse_aired(body: bytes) -> Play:
    """Read an `aired` message; raises `InvalidMessageError` without quoting the body."""
    try:
        message = AiredMessage.model_validate_json(body)
    except ValidationError as error:
        fields = (".".join(map(str, item["loc"])) or "body" for item in error.errors())
        raise InvalidMessageError(f"does not match the contract: {', '.join(fields)}") from None
    try:
        started_at = datetime.fromisoformat(message.started_at)
    except ValueError:
        raise InvalidMessageError("started_at is not a time") from None
    texts = (message.title, message.artist, message.track_key)
    if message.channel_id > MAX_CHANNEL_ID or not all(map(_storable, texts)):
        raise InvalidMessageError("cannot be stored")
    return Play(
        id=UUID(message.id),
        channel_id=message.channel_id,
        started_at=started_at,
        airing_id=None if message.airing_id is None else UUID(message.airing_id),
        track_key=message.track_key,
        title=message.title,
        artist=message.artist,
    )
