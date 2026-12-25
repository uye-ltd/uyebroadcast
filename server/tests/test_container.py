import asyncio

from app.config import ScheduleSettings, Settings
from app.container import open_container


async def test_the_scheduler_runs_with_the_application(settings: Settings) -> None:
    config = settings.model_copy(update={"schedule": ScheduleSettings()})

    async with open_container(config):
        names = [task.get_name() for task in asyncio.all_tasks()]

    assert "scheduler" in names
    assert "scheduler" not in [task.get_name() for task in asyncio.all_tasks()]
