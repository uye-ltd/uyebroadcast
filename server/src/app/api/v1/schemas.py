from pydantic import BaseModel


class Me(BaseModel):
    """The signed-in editor."""

    username: str | None
    roles: list[str]
