from fastapi import APIRouter

from app.api.dependencies.identity import Editor
from app.api.v1.schemas import Me

router = APIRouter(prefix="/me", tags=["me"])


@router.get("")
async def profile(editor: Editor) -> Me:
    """Return the username and roles of the caller."""
    return Me(username=editor.username, roles=sorted(editor.roles))
