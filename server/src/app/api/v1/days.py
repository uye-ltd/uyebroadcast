from dataclasses import dataclass
from datetime import date
from typing import Annotated, Final, final
from uuid import UUID

from fastapi import APIRouter, Depends, Path, Query

from app.api.dependencies.catalogue import CatalogueDependency, TrackAudioDependency
from app.api.dependencies.clock import ClockDependency
from app.api.dependencies.identity import Editor, author
from app.api.dependencies.store import Store
from app.api.errors import problem_responses
from app.api.v1.schemas import (
    MAX_INT,
    AiringDetailOut,
    AiringEpisodeIn,
    AiringIn,
    CalendarOut,
    DateOut,
    DayOut,
    DaySummaryOut,
    DayVersionIn,
    RebuildIn,
    SentOut,
    SlotIn,
    SwapIn,
    TracklistIn,
    Version,
)
from app.services.day_edits import (
    change_slot,
    delete_airing,
    insert_airing,
    refresh_airing,
    replace_airing_tracks,
    replace_episode,
    swap_airings,
)
from app.services.day_planning import DayEdit, create_day, rebuild_day, send_everything
from app.services.day_views import calendar, get_airing, get_date, get_day
from app.services.timing import Clock

router = APIRouter(tags=["days"])

ChannelId = Annotated[int, Path(ge=1, le=MAX_INT)]

DAY: Final[str] = "/channels/{channel_id}/days/{on}"
AIRING: Final[str] = f"{DAY}/airings/{{airing_id}}"


@final
@dataclass(frozen=True, slots=True)
class Target:
    """A day of the path, the editor who asks for it, and the clock."""

    channel_id: int
    on: date
    author: str
    clock: Clock

    def at(self, version: int) -> DayEdit:
        """Return an edit of the version the editor read."""
        return DayEdit(self.channel_id, self.on, version, self.author, self.clock)


def get_target(
    channel_id: ChannelId,
    on: date,
    editor: Editor,
    clock: ClockDependency,
) -> Target:
    """Return the day of the path."""
    return Target(channel_id, on, author(editor), clock)


TargetDay = Annotated[Target, Depends(get_target)]


@router.get("/days", name="calendar")
async def list_days(
    since: Annotated[date, Query()],
    until: Annotated[date, Query()],
    _: Editor,
    store: Store,
) -> CalendarOut:
    """Return the state of the built days between two dates, both included."""
    return CalendarOut(
        items=[DaySummaryOut.of(summary) for summary in await calendar(store, since, until)]
    )


@router.post("/days/send", name="send")
async def send(_: Editor, store: Store, clock: ClockDependency) -> SentOut:
    """Send the channel list and every ready day from today on to the radio again."""
    return SentOut(messages=await send_everything(store, clock))


@router.get("/days/{on}", name="get_date")
async def one_date(on: date, _: Editor, store: Store, clock: ClockDependency) -> DateOut:
    """Return the days of all channels for one date, without tracks."""
    return DateOut.of(await get_date(store, on, clock))


@router.get(DAY, name="get", responses=problem_responses(404))
async def get_one(target: TargetDay, store: Store) -> DayOut:
    """Return the day of a channel, without tracks."""
    return DayOut.of(await get_day(store, target.channel_id, target.on, target.clock))


@router.post(DAY, name="build", status_code=201, responses=problem_responses(404, 409))
async def build(target: TargetDay, store: Store) -> DayOut:
    """Build a day by the rules, from today up to 14 days ahead."""
    view = await create_day(store, target.clock, target.channel_id, target.on, target.author)
    return DayOut.of(view)


@router.post(f"{DAY}/rebuild", name="rebuild", responses=problem_responses(404, 409))
async def rebuild(target: TargetDay, body: RebuildIn, store: Store) -> DayOut:
    """Draw a day again; locked airings stay, and manual ones unless told otherwise."""
    edit = target.at(body.version)
    return DayOut.of(await rebuild_day(store, edit, keep_manual=body.keep_manual))


@router.post(
    f"{DAY}/airings",
    name="insert_airing",
    status_code=201,
    responses=problem_responses(404, 409),
)
async def insert(target: TargetDay, body: AiringIn, store: Store) -> DayOut:
    """Put an episode into a hole, or in place of the airings the body names."""
    return DayOut.of(await insert_airing(store, target.at(body.version), body.data()))


@router.get(AIRING, name="get_airing", responses=problem_responses(404))
async def one_airing(
    target: TargetDay,
    airing_id: UUID,
    store: Store,
    audio: TrackAudioDependency,
) -> AiringDetailOut:
    """Return an airing with its tracks."""
    view, airing = await get_airing(
        store,
        target.channel_id,
        target.on,
        airing_id,
        target.clock,
    )
    playable = await audio.find([track.key for track in airing.tracks])
    return AiringDetailOut.of(view, airing, playable)


@router.put(AIRING, name="change_slot", responses=problem_responses(404, 409))
async def slot(target: TargetDay, airing_id: UUID, body: SlotIn, store: Store) -> DayOut:
    """Move or stretch an airing within free time, or change its start mode."""
    return DayOut.of(await change_slot(store, target.at(body.version), airing_id, body.data()))


@router.delete(AIRING, name="delete_airing", responses=problem_responses(404, 409))
async def delete(
    target: TargetDay,
    airing_id: UUID,
    version: Annotated[Version, Query()],
    store: Store,
) -> DayOut:
    """Remove an airing, leaving a hole."""
    return DayOut.of(await delete_airing(store, target.at(version), airing_id))


@router.post(f"{AIRING}/swap", name="swap_airings", responses=problem_responses(404, 409))
async def swap(target: TargetDay, airing_id: UUID, body: SwapIn, store: Store) -> DayOut:
    """Exchange two airings; those between them shift when the lengths differ."""
    edit = target.at(body.version)
    return DayOut.of(await swap_airings(store, edit, airing_id, body.with_airing_id))


@router.put(f"{AIRING}/episode", name="replace_episode", responses=problem_responses(404, 409))
async def episode(
    target: TargetDay,
    airing_id: UUID,
    body: AiringEpisodeIn,
    store: Store,
) -> DayOut:
    """Air another episode in the same slot."""
    edit = target.at(body.version)
    return DayOut.of(await replace_episode(store, edit, airing_id, body.episode_id))


@router.put(f"{AIRING}/tracks", name="replace_tracks", responses=problem_responses(404, 409))
async def tracks(
    target: TargetDay,
    airing_id: UUID,
    body: TracklistIn,
    store: Store,
    catalogue: CatalogueDependency,
) -> DayOut:
    """Replace the tracklist of an airing; its episode does not change."""
    edit = target.at(body.version)
    return DayOut.of(await replace_airing_tracks(store, catalogue, edit, airing_id, body.keys))


@router.post(f"{AIRING}/refresh", name="refresh_airing", responses=problem_responses(404, 409))
async def refresh(
    target: TargetDay,
    airing_id: UUID,
    body: DayVersionIn,
    store: Store,
) -> DayOut:
    """Copy the current titles, cover and tracks of the episode into its airing."""
    return DayOut.of(await refresh_airing(store, target.at(body.version), airing_id))
