from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query

from app.api.dependencies.clock import ClockDependency
from app.api.dependencies.identity import Editor
from app.api.dependencies.store import Store
from app.api.errors import problem_responses
from app.api.v1.schemas import (
    ProgrammeChangeOut,
    ProgrammeIn,
    ProgrammeOut,
    ProgrammePage,
    ProgrammeParams,
    ProgrammeUpdate,
    Version,
)
from app.services.programmes import (
    create_programme,
    delete_programme,
    get_programme,
    list_programmes,
    set_archived,
    update_programme,
)

router = APIRouter(prefix="/programmes", tags=["programmes"])


@router.get("", name="list")
async def list_all(
    params: Annotated[ProgrammeParams, Query()],
    _: Editor,
    store: Store,
) -> ProgrammePage:
    """List programmes by title."""
    page = await list_programmes(store, params.q, params.archived, params.cursor, params.limit)
    return ProgrammePage(
        items=[ProgrammeOut.of(view) for view in page.items],
        next_cursor=page.next_cursor,
    )


@router.post("", name="create", status_code=201, responses=problem_responses(409))
async def create(body: ProgrammeIn, _: Editor, store: Store) -> ProgrammeOut:
    """Create a programme."""
    return ProgrammeOut.of(await create_programme(store, body.data()))


@router.get("/{programme_id}", name="get", responses=problem_responses(404))
async def get_one(programme_id: UUID, _: Editor, store: Store) -> ProgrammeOut:
    """Return a programme."""
    return ProgrammeOut.of(await get_programme(store, programme_id))


@router.put("/{programme_id}", name="update", responses=problem_responses(404, 409))
async def update(
    programme_id: UUID,
    body: ProgrammeUpdate,
    _: Editor,
    store: Store,
) -> ProgrammeChangeOut:
    """Replace the fields of a programme; ready episodes that stop fitting return to draft."""
    change = await update_programme(store, programme_id, body.version, body.data())
    return ProgrammeChangeOut(
        **ProgrammeOut.of(change.view).model_dump(),
        demoted_episodes=list(change.demoted_episodes),
    )


@router.post("/{programme_id}/archive", name="archive", responses=problem_responses(404))
async def archive(
    programme_id: UUID,
    _: Editor,
    store: Store,
    clock: ClockDependency,
) -> ProgrammeOut:
    """Archive a programme."""
    return ProgrammeOut.of(await set_archived(store, programme_id, clock()))


@router.post("/{programme_id}/unarchive", name="unarchive", responses=problem_responses(404))
async def unarchive(programme_id: UUID, _: Editor, store: Store) -> ProgrammeOut:
    """Bring a programme back from the archive."""
    return ProgrammeOut.of(await set_archived(store, programme_id, None))


@router.delete(
    "/{programme_id}",
    name="delete",
    status_code=204,
    responses=problem_responses(404, 409),
)
async def delete(
    programme_id: UUID,
    version: Annotated[Version, Query()],
    _: Editor,
    store: Store,
) -> None:
    """Delete a programme that has no episodes and no windows."""
    await delete_programme(store, programme_id, version)
