from fastapi import APIRouter

from app.api.errors import PROBLEM_RESPONSES, problem_responses
from app.api.v1.aired import router as aired_router
from app.api.v1.audio import router as audio_router
from app.api.v1.catalogue import router as catalogue_router
from app.api.v1.channels import router as channels_router
from app.api.v1.covers import router as covers_router
from app.api.v1.days import router as days_router
from app.api.v1.episodes import router as episodes_router
from app.api.v1.me import router as me_router
from app.api.v1.programmes import router as programmes_router

router = APIRouter(prefix="/api/v1", responses=PROBLEM_RESPONSES | problem_responses(401, 403))
router.include_router(me_router)
router.include_router(catalogue_router)
router.include_router(audio_router)
router.include_router(covers_router)
router.include_router(programmes_router)
router.include_router(episodes_router)
router.include_router(channels_router)
router.include_router(days_router)
router.include_router(aired_router)
