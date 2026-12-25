from typing import Annotated

from fastapi import APIRouter, Query

from app.api.dependencies.identity import Editor
from app.api.dependencies.store import Store
from app.api.v1.schemas import AiredOut, AiredPage, AiredParams
from app.services.aired import AiredFilter, list_plays

router = APIRouter(tags=["aired"])


@router.get("/aired", name="list")
async def aired(
    params: Annotated[AiredParams, Query()],
    _: Editor,
    store: Store,
) -> AiredPage:
    """Return the tracks that went on air, the newest first."""
    where = AiredFilter(
        channel_id=params.channel_id,
        since=params.on or params.since,
        until=params.on or params.until,
        track_key=params.track_key,
    )
    page = await list_plays(store, where, params.cursor, params.limit)
    return AiredPage(items=[AiredOut.of(e) for e in page.items], next_cursor=page.next_cursor)
