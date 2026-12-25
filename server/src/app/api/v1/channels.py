from datetime import date
from typing import Annotated

from fastapi import APIRouter, Path, Query

from app.api.dependencies.clock import ClockDependency
from app.api.dependencies.identity import Editor
from app.api.dependencies.store import Store
from app.api.errors import problem_responses
from app.api.v1.schemas import (
    MAX_INT,
    ChannelIn,
    ChannelList,
    ChannelOut,
    ChannelRulesOut,
    ChannelUpdate,
    CopyWeekdayIn,
    DayIn,
    DayRulesOut,
    SpecialDateIn,
    Version,
)
from app.services.channels import (
    create_channel,
    get_channel,
    list_channels,
    set_channel_archived,
    update_channel,
)
from app.services.rules import (
    DayRef,
    channel_rules,
    copy_weekday,
    create_date,
    delete_date,
    replace_day,
)

router = APIRouter(prefix="/channels", tags=["channels"], responses=problem_responses(404))

ChannelId = Annotated[int, Path(ge=1, le=MAX_INT)]
Weekday = Annotated[int, Path(ge=0, le=6)]


@router.get("", name="list")
async def list_all(
    _: Editor,
    store: Store,
    archived: bool | None = None,
) -> ChannelList:
    """List channels in their order."""
    channels = await list_channels(store, archived)
    return ChannelList(items=[ChannelOut.of(channel) for channel in channels])


@router.post("", name="create", status_code=201, responses=problem_responses(409))
async def create(body: ChannelIn, _: Editor, store: Store) -> ChannelOut:
    """Create a channel."""
    return ChannelOut.of(await create_channel(store, body.data()))


@router.get("/{channel_id}", name="get")
async def get_one(channel_id: ChannelId, _: Editor, store: Store) -> ChannelOut:
    """Return a channel."""
    return ChannelOut.of(await get_channel(store, channel_id))


@router.put("/{channel_id}", name="update", responses=problem_responses(409))
async def update(
    channel_id: ChannelId,
    body: ChannelUpdate,
    _: Editor,
    store: Store,
) -> ChannelOut:
    """Replace the fields of a channel."""
    return ChannelOut.of(await update_channel(store, channel_id, body.version, body.data()))


@router.post("/{channel_id}/archive", name="archive", responses=problem_responses(409))
async def archive(
    channel_id: ChannelId,
    _: Editor,
    store: Store,
    clock: ClockDependency,
) -> ChannelOut:
    """Archive a channel."""
    return ChannelOut.of(await set_channel_archived(store, channel_id, clock()))


@router.post("/{channel_id}/unarchive", name="unarchive")
async def unarchive(channel_id: ChannelId, _: Editor, store: Store) -> ChannelOut:
    """Bring a channel back from the archive."""
    return ChannelOut.of(await set_channel_archived(store, channel_id, None))


@router.get("/{channel_id}/rules", name="rules")
async def rules(
    channel_id: ChannelId,
    _: Editor,
    store: Store,
    since: Annotated[date | None, Query()] = None,
) -> ChannelRulesOut:
    """Return the weekly template and the special dates, with gaps and warnings."""
    return ChannelRulesOut.of(await channel_rules(store, channel_id, since))


@router.put(
    "/{channel_id}/weekdays/{weekday}",
    name="replace_weekday",
    responses=problem_responses(409),
)
async def replace_weekday(
    channel_id: ChannelId,
    weekday: Weekday,
    body: DayIn,
    _: Editor,
    store: Store,
) -> DayRulesOut:
    """Replace all windows of a weekday of the template (0 is Monday)."""
    ref = DayRef(channel_id, weekday=weekday)
    return DayRulesOut.of(await replace_day(store, ref, body.version, body.domain()))


@router.post(
    "/{channel_id}/weekdays/{weekday}/copy",
    name="copy_weekday",
    responses=problem_responses(409),
)
async def copy(
    channel_id: ChannelId,
    weekday: Weekday,
    body: CopyWeekdayIn,
    _: Editor,
    store: Store,
) -> ChannelRulesOut:
    """Copy the windows of a weekday onto other weekdays."""
    ref = DayRef(channel_id, weekday=weekday)
    targets = {target.weekday: target.version for target in body.targets}
    await copy_weekday(store, ref, body.version, targets)
    return ChannelRulesOut.of(await channel_rules(store, channel_id, None))


@router.post(
    "/{channel_id}/dates/{on}",
    name="create_date",
    status_code=201,
    responses=problem_responses(409),
)
async def add_date(
    channel_id: ChannelId,
    on: date,
    body: SpecialDateIn,
    _: Editor,
    store: Store,
) -> DayRulesOut:
    """Give a date its own rules, copied from its weekday or empty."""
    return DayRulesOut.of(await create_date(store, channel_id, on, copy=body.copy_template))


@router.put("/{channel_id}/dates/{on}", name="replace_date", responses=problem_responses(409))
async def replace_date(
    channel_id: ChannelId,
    on: date,
    body: DayIn,
    _: Editor,
    store: Store,
) -> DayRulesOut:
    """Replace all windows of a special date."""
    ref = DayRef(channel_id, on=on)
    return DayRulesOut.of(await replace_day(store, ref, body.version, body.domain()))


@router.delete(
    "/{channel_id}/dates/{on}",
    name="delete_date",
    status_code=204,
    responses=problem_responses(409),
)
async def remove_date(
    channel_id: ChannelId,
    on: date,
    version: Annotated[Version, Query()],
    _: Editor,
    store: Store,
) -> None:
    """Return a date to the weekly template."""
    await delete_date(store, channel_id, on, version)
