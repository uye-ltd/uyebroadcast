from typing import Annotated, Any, Final
from uuid import UUID

from fastapi import APIRouter, Header, Response, UploadFile

from app.api.dependencies.identity import Editor
from app.api.dependencies.store import ImagesDependency, Store
from app.api.errors import problem_responses
from app.api.v1.schemas import CoverOut
from app.services.covers import MAX_UPLOAD_BYTES, cover_data, upload_cover

# A cover ID always names the same bytes; only the editor's own browser may keep them.
CACHE_CONTROL: Final[str] = "private, max-age=31536000, immutable"
JPEG_RESPONSES: Final[dict[int | str, dict[str, Any]]] = {
    200: {"content": {"image/jpeg": {}}, "description": "JPEG image"},
    304: {"description": "Not Modified"},
    **problem_responses(404),
}

router = APIRouter(prefix="/covers", tags=["covers"])

IfNoneMatch = Annotated[str | None, Header()]


@router.post("", name="upload", status_code=201, responses=problem_responses(413))
async def upload(file: UploadFile, _: Editor, store: Store, images: ImagesDependency) -> CoverOut:
    """Upload a JPEG, PNG or WebP image of up to 10 MiB; it is re-encoded as JPEG."""
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    return CoverOut.of(await upload_cover(store, images, data))


async def _serve(store: Store, cover_id: UUID, known: str | None, *, thumbnail: bool) -> Response:
    etag = f'"{cover_id}{"-thumbnail" if thumbnail else ""}"'
    headers = {"ETag": etag, "Cache-Control": CACHE_CONTROL}
    data = await cover_data(store, cover_id, thumbnail=thumbnail)
    if known is not None and etag in (tag.strip().removeprefix("W/") for tag in known.split(",")):
        return Response(status_code=304, headers=headers)
    return Response(data, media_type="image/jpeg", headers=headers)


@router.get("/{cover_id}/image", name="image", response_class=Response, responses=JPEG_RESPONSES)
async def image(
    cover_id: UUID,
    _: Editor,
    store: Store,
    if_none_match: IfNoneMatch = None,
) -> Response:
    """Return the JPEG of a cover."""
    return await _serve(store, cover_id, if_none_match, thumbnail=False)


@router.get(
    "/{cover_id}/thumbnail",
    name="thumbnail",
    response_class=Response,
    responses=JPEG_RESPONSES,
)
async def thumbnail(
    cover_id: UUID,
    _: Editor,
    store: Store,
    if_none_match: IfNoneMatch = None,
) -> Response:
    """Return the thumbnail of a cover."""
    return await _serve(store, cover_id, if_none_match, thumbnail=True)
