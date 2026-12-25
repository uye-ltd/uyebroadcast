from fastapi import APIRouter

from app.api.errors import PROBLEM_RESPONSES, problem_responses
from app.api.v1.me import router as me_router

router = APIRouter(prefix="/api/v1", responses=PROBLEM_RESPONSES | problem_responses(401, 403))
router.include_router(me_router)
