from collections.abc import Container
from dataclasses import asdict
from datetime import date, datetime
from typing import Annotated, Final, Self
from uuid import UUID

from pydantic import AfterValidator, BaseModel, Field, StringConstraints, model_validator

from app.services.aired import AiredEntry
from app.services.catalogue import Facet, FacetKind, Release, Source, TrackSnapshot
from app.services.channels import Channel, ChannelColor, ChannelData
from app.services.covers import Cover
from app.services.day_edits import NewAiring, Slot
from app.services.day_views import ChannelDay, DateView, DayState, DayWarningCode
from app.services.days import Airing, DayStatus, DaySummary, HoleReason
from app.services.episodes import (
    EpisodeData,
    EpisodeDetail,
    EpisodeSummary,
    NewEpisode,
    Status,
    TrackUsage,
)
from app.services.programmes import ProgrammeData, ProgrammeView, StartMode
from app.services.rules import ChannelRules, DayView, WarningCode
from app.services.slugs import MAX_SLUG_LENGTH, SLUG_PATTERN
from app.services.timing import Fit
from app.services.windows import DAY_MINUTES, Option, Pick, Window

# Postgres text cannot hold NUL.
NO_NUL: Final[str] = r"^[^\x00]*$"
MAX_YEAR: Final[int] = 9999
MAX_DURATION_MS: Final[int] = 2**31 - 1

type Text = Annotated[str, Field(max_length=200, pattern=NO_NUL)]
type Year = Annotated[int, Field(ge=0, le=MAX_YEAR)]
type Duration = Annotated[int, Field(ge=0, le=MAX_DURATION_MS)]


class PageParams(BaseModel):
    """Query parameters of a paged listing."""

    cursor: str | None = Field(default=None, max_length=2000)
    limit: int = Field(default=50, ge=1, le=100)


class TrackParams(PageParams):
    """Query parameters of the track search."""

    q: Text | None = None
    tags: list[Text] = Field(default_factory=list, max_length=50)
    label_keys: list[Text] = Field(default_factory=list, max_length=50)
    year_from: Year | None = None
    year_to: Year | None = None
    duration_min_ms: Duration | None = None
    duration_max_ms: Duration | None = None


class ReleaseParams(PageParams):
    """Query parameters of the release search; `label` is a label facet key."""

    q: Text | None = None
    year: Year | None = None
    label: Text | None = None
    main_only: bool = True


class Me(BaseModel):
    """The signed-in editor."""

    username: str | None
    roles: list[str]


class TrackOut(BaseModel):
    """A catalogue track."""

    key: str
    title: str
    artists: list[str]
    duration_ms: int | None
    isrc: str | None
    release_title: str | None
    year: int | None
    label: str | None
    cover_url: str | None
    track_id: int
    playable: bool

    @classmethod
    def of(cls, track: TrackSnapshot, *, playable: bool) -> Self:
        """Build the response of a snapshot."""
        return cls.model_validate(asdict(track) | {"playable": playable})


class TrackPage(BaseModel):
    """One page of tracks."""

    items: list[TrackOut]
    next_cursor: str | None


class ReleaseOut(BaseModel):
    """A release; `incomplete` when the catalogue holds fewer tracks than it declares."""

    source: Source
    release_key: str
    title: str
    artists: list[str]
    type: str | None
    released: str | None
    year: int | None
    label: str | None
    label_key: str | None
    cover_url: str | None
    url: str | None
    track_count: int
    total_tracks: int | None
    duration_ms: int | None
    is_main: bool
    incomplete: bool

    @classmethod
    def of(cls, release: Release) -> Self:
        """Build the response of a release."""
        return cls.model_validate(asdict(release) | {"incomplete": release.incomplete})


class ReleasePage(BaseModel):
    """One page of releases."""

    items: list[ReleaseOut]
    next_cursor: str | None


class ReleaseTrackOut(BaseModel):
    """One position of a release."""

    position: int
    disc_number: int | None
    track_number: int | None
    track: TrackOut


class ReleaseDetailOut(ReleaseOut):
    """A release with its tracks."""

    tracks: list[ReleaseTrackOut]


class FacetOut(BaseModel):
    """A tag or label suggestion."""

    kind: FacetKind
    key: str
    name: str
    tracks: int

    @classmethod
    def of(cls, facet: Facet) -> Self:
        """Build the response of a facet."""
        return cls.model_validate(asdict(facet))


class FacetList(BaseModel):
    """Suggestions, the most used first."""

    items: list[FacetOut]


MAX_INT: Final[int] = 2**31 - 1

type Version = Annotated[int, Field(ge=1, le=MAX_INT)]
type Number = Annotated[int, Field(ge=1, le=MAX_INT)]
type Title = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=200, pattern=NO_NUL),
]
type OptionalTitle = Annotated[
    str,
    StringConstraints(strip_whitespace=True, max_length=200, pattern=NO_NUL),
    AfterValidator(lambda value: value or None),
]
type Description = Annotated[str, Field(max_length=5000, pattern=NO_NUL)]
type Slug = Annotated[str, Field(max_length=MAX_SLUG_LENGTH, pattern=SLUG_PATTERN)]
type Color = Annotated[
    str,
    Field(pattern=r"^#[0-9a-fA-F]{6}$"),
    AfterValidator(str.lower),
]
type TrackKey = Annotated[str, Field(max_length=255, pattern=NO_NUL)]


class CoverOut(BaseModel):
    """A stored cover."""

    id: UUID
    width: int
    height: int

    @classmethod
    def of(cls, cover: Cover) -> Self:
        """Build the response of a cover."""
        return cls.model_validate(asdict(cover))


class ProgrammeParams(PageParams):
    """Query parameters of the programme list."""

    q: Text | None = None
    archived: bool | None = None


class ProgrammeIn(BaseModel):
    """The fields of a programme; without a slug one is derived from the title or kept."""

    title: Title
    slug: Slug | None = None
    description: Description = ""
    color: Color
    cover_id: UUID | None = None
    duration_minutes: int = Field(ge=1, le=1440)
    start_mode: StartMode = "soft"

    def data(self) -> ProgrammeData:
        """Return the fields for the use case."""
        return ProgrammeData(
            title=self.title,
            slug=self.slug,
            description=self.description,
            color=self.color,
            cover_id=self.cover_id,
            duration_minutes=self.duration_minutes,
            start_mode=self.start_mode,
        )


class ProgrammeUpdate(ProgrammeIn):
    """New fields of a programme at the version they were read."""

    version: Version


class ProgrammeOut(BaseModel):
    """A programme."""

    id: UUID
    title: str
    slug: str
    description: str
    color: str
    cover_id: UUID | None
    duration_minutes: int
    start_mode: StartMode
    version: int
    archived_at: datetime | None
    next_episode_number: int

    @classmethod
    def of(cls, view: ProgrammeView) -> Self:
        """Build the response of a programme."""
        values = asdict(view.programme) | {"next_episode_number": view.next_episode_number}
        return cls.model_validate(values)


class ProgrammeChangeOut(ProgrammeOut):
    """A changed programme with the numbers of the episodes that returned to draft."""

    demoted_episodes: list[int]


class ProgrammePage(BaseModel):
    """One page of programmes."""

    items: list[ProgrammeOut]
    next_cursor: str | None


class EpisodeParams(PageParams):
    """Query parameters of the episode list."""

    programme_id: UUID | None = None
    status: Status | None = None
    q: Text | None = None


class EpisodeIn(BaseModel):
    """A new episode."""

    programme_id: UUID
    number: Number | None = None
    title: OptionalTitle | None = None
    description: Description = ""
    cover_id: UUID | None = None

    def data(self) -> NewEpisode:
        """Return the fields for the use case."""
        return NewEpisode(
            programme_id=self.programme_id,
            number=self.number,
            title=self.title,
            description=self.description,
            cover_id=self.cover_id,
        )


class EpisodeUpdate(BaseModel):
    """New fields of an episode at the version they were read."""

    version: Version
    number: Number
    title: OptionalTitle | None = None
    description: Description = ""
    cover_id: UUID | None = None
    status: Status

    def data(self) -> EpisodeData:
        """Return the fields for the use case."""
        return EpisodeData(
            number=self.number,
            title=self.title,
            description=self.description,
            cover_id=self.cover_id,
            status=self.status,
        )


class TracklistIn(BaseModel):
    """The ordered keys of the whole tracklist."""

    version: Version
    keys: list[TrackKey]


class ReleaseIn(BaseModel):
    """A release to append."""

    version: Version
    source: Source
    release_key: Annotated[str, Field(max_length=300, pattern=NO_NUL)]


class EpisodeTrackOut(BaseModel):
    """A position of an episode with the stored copy of its track."""

    position: int
    key: str
    title: str
    artists: list[str]
    duration_ms: int | None
    isrc: str | None
    release_title: str | None
    year: int | None
    label: str | None
    cover_url: str | None
    playable: bool


class RepeatOut(BaseModel):
    """A track listed more than once."""

    key: str
    positions: list[int]


class EpisodeBase(BaseModel):
    """What lists and details of episodes share."""

    id: UUID
    programme_id: UUID
    programme_title: str
    number: int
    title: str | None
    description: str
    cover_id: UUID | None
    status: Status
    version: int
    updated_by: str
    created_at: datetime
    updated_at: datetime
    slot_ms: int
    total_ms: int
    fit: Fit


class EpisodeSummaryOut(EpisodeBase):
    """An episode in a list."""

    track_count: int
    without_duration: int

    @classmethod
    def of(cls, summary: EpisodeSummary) -> Self:
        """Build the response of a list item."""
        return cls.model_validate(
            asdict(summary.episode)
            | {
                "programme_title": summary.programme_title,
                "slot_ms": summary.slot_ms,
                "total_ms": summary.total_ms,
                "fit": summary.fit,
                "track_count": summary.track_count,
                "without_duration": summary.without_duration,
            }
        )


class EpisodeOut(EpisodeBase):
    """An episode with its tracks and what keeps it from being ready."""

    tracks: list[EpisodeTrackOut]
    without_duration_positions: list[int]
    repeats: list[RepeatOut]
    can_be_ready: bool

    @classmethod
    def of(cls, detail: EpisodeDetail, playable: Container[str]) -> Self:
        """Build the response of an episode; `playable` holds the keys with audio."""
        tracks = [
            asdict(track) | {"position": position, "playable": track.key in playable}
            for position, track in enumerate(detail.tracks, 1)
        ]
        return cls.model_validate(
            asdict(detail.episode)
            | {
                "programme_title": detail.programme.title,
                "slot_ms": detail.slot_ms,
                "total_ms": detail.total_ms,
                "fit": detail.fit,
                "tracks": tracks,
                "without_duration_positions": list(detail.without_duration),
                "repeats": [asdict(repeat) for repeat in detail.repeats],
                "can_be_ready": detail.can_be_ready,
            }
        )


class EpisodeChangeOut(EpisodeOut):
    """A changed episode: `demoted` when the change returned a ready episode to draft."""

    demoted: bool
    incomplete_release: bool


class EpisodePage(BaseModel):
    """One page of episodes."""

    items: list[EpisodeSummaryOut]
    next_cursor: str | None


class EpisodeRefOut(BaseModel):
    """Another episode that uses a track."""

    id: UUID
    programme_id: UUID
    programme_title: str
    number: int
    title: str | None
    status: Status


class UsageOut(BaseModel):
    """A track of the episode and the other episodes that use it."""

    key: str
    episodes: list[EpisodeRefOut]

    @classmethod
    def of(cls, usage: TrackUsage) -> Self:
        """Build the response of one track."""
        return cls.model_validate(asdict(usage))


class UsageList(BaseModel):
    """The tracks of an episode that other episodes use."""

    items: list[UsageOut]


type Tag = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=100, pattern=NO_NUL),
]
type Minute = Annotated[int, Field(ge=0, le=1440)]


class ChannelIn(BaseModel):
    """The fields of a channel; without a slug one is derived from the title or kept."""

    title: Title
    slug: Slug | None = None
    color: ChannelColor
    crossfade_seconds: int = Field(default=0, ge=0, le=30)
    tags: list[Tag] = Field(default_factory=list, max_length=100)
    sort_order: int = Field(default=0, ge=-MAX_INT, le=MAX_INT)

    def data(self) -> ChannelData:
        """Return the fields for the use case."""
        return ChannelData(
            title=self.title,
            slug=self.slug,
            color=self.color,
            crossfade_seconds=self.crossfade_seconds,
            tags=tuple(self.tags),
            sort_order=self.sort_order,
        )


class ChannelUpdate(ChannelIn):
    """New fields of a channel at the version they were read."""

    version: Version


class ChannelOut(BaseModel):
    """A channel; `crossfade` is what the channel list message carries."""

    id: int
    title: str
    slug: str
    color: ChannelColor
    crossfade_seconds: int
    crossfade: bool
    tags: list[str]
    sort_order: int
    version: int
    archived_at: datetime | None

    @classmethod
    def of(cls, channel: Channel) -> Self:
        """Build the response of a channel."""
        return cls.model_validate(asdict(channel) | {"crossfade": channel.crossfade})


class ChannelList(BaseModel):
    """Channels in their order."""

    items: list[ChannelOut]


class OptionIO(BaseModel):
    """A programme of a window."""

    programme_id: UUID
    weight: int = Field(ge=1, le=100)
    pick: Pick
    rest_days: int = Field(default=0, ge=0, le=3650)


class WindowIO(BaseModel):
    """A window in minutes from midnight UTC."""

    start_minute: Minute
    end_minute: Minute
    options: list[OptionIO] = Field(min_length=1, max_length=100)


class DayIn(BaseModel):
    """All windows of a day at the version it was read (0 for a weekday never saved)."""

    version: int = Field(ge=0, le=MAX_INT)
    windows: list[WindowIO] = Field(max_length=1440)

    def domain(self) -> list[Window]:
        """Return the windows for the use case."""
        return [
            Window(
                window.start_minute,
                window.end_minute,
                tuple(Option(**option.model_dump()) for option in window.options),
            )
            for window in self.windows
        ]


class CopyTarget(BaseModel):
    """A weekday to overwrite, at the version it was read."""

    weekday: int = Field(ge=0, le=6)
    version: int = Field(ge=0, le=MAX_INT)


class CopyWeekdayIn(BaseModel):
    """The version of the source and the weekdays to overwrite."""

    version: int = Field(ge=0, le=MAX_INT)
    targets: list[CopyTarget] = Field(min_length=1, max_length=6)


class SpecialDateIn(BaseModel):
    """How a new special date starts."""

    copy_template: bool = True


class GapOut(BaseModel):
    """Uncovered minutes of a day."""

    start_minute: int
    end_minute: int


class RuleWarningOut(BaseModel):
    """An option that may leave its window empty."""

    code: WarningCode
    programme_id: UUID
    start_minute: int


class DayRulesOut(BaseModel):
    """The rules of a weekday (0 is Monday) or of a special date."""

    weekday: int | None
    date: date | None
    version: int
    windows: list[WindowIO]
    gaps: list[GapOut]
    warnings: list[RuleWarningOut]

    @classmethod
    def of(cls, view: DayView) -> Self:
        """Build the response of a day."""
        rules = view.rules
        return cls.model_validate(
            {
                "weekday": rules.weekday,
                "date": rules.on,
                "version": rules.version,
                "windows": [asdict(window) for window in rules.windows],
                "gaps": [asdict(gap) for gap in view.gaps],
                "warnings": [asdict(warning) for warning in view.warnings],
            }
        )


class ChannelRulesOut(BaseModel):
    """The seven weekdays of the template and the special dates."""

    weekdays: list[DayRulesOut]
    dates: list[DayRulesOut]

    @classmethod
    def of(cls, rules: ChannelRules) -> Self:
        """Build the response of the rules of a channel."""
        return cls(
            weekdays=[DayRulesOut.of(day) for day in rules.weekdays],
            dates=[DayRulesOut.of(day) for day in rules.dates],
        )


class RebuildIn(BaseModel):
    """How to draw a day again."""

    version: Version
    keep_manual: bool = True


class AiringIn(BaseModel):
    """An episode to put into a day; without an end it lasts as long as its programme.

    `replaces` lists the airings that may be removed to make room.
    """

    version: Version
    episode_id: UUID
    start_minute: Minute
    end_minute: Minute | None = None
    replaces: list[UUID] = Field(default_factory=list, max_length=DAY_MINUTES)

    def data(self) -> NewAiring:
        """Return the fields for the use case."""
        return NewAiring(
            episode_id=self.episode_id,
            start_minute=self.start_minute,
            end_minute=self.end_minute,
            replaces=frozenset(self.replaces),
        )


class SlotIn(BaseModel):
    """The time and the start mode of an airing."""

    version: Version
    start_minute: Minute
    end_minute: Minute
    start_mode: StartMode

    def data(self) -> Slot:
        """Return the fields for the use case."""
        return Slot(self.start_minute, self.end_minute, self.start_mode)


class SwapIn(BaseModel):
    """The airing to exchange places with."""

    version: Version
    with_airing_id: UUID


class AiringEpisodeIn(BaseModel):
    """The episode to air instead."""

    version: Version
    episode_id: UUID


class DayVersionIn(BaseModel):
    """The version of the day that was read."""

    version: Version


class AiringOut(BaseModel):
    """An airing; the titles, the colour and the cover are copies made when it was scheduled.

    `programme_id` and `episode_id` are null once the original is deleted. `outdated` tells that
    the episode changed after it was copied. `effective_ms` is `total_ms` less the crossfades
    of the channel between the tracks; `fit` compares it with the slot.
    """

    id: UUID
    start_minute: int
    end_minute: int
    start_mode: StartMode
    programme_id: UUID | None
    programme_title: str
    programme_slug: str
    color: str
    cover_id: UUID | None
    episode_id: UUID | None
    episode_number: int
    episode_title: str | None
    manual: bool
    locked: bool
    outdated: bool
    track_count: int
    slot_ms: int
    total_ms: int
    effective_ms: int
    fit: Fit

    @staticmethod
    def values(view: DayState, airing: Airing) -> dict[str, object]:
        """Return the fields of an airing of a day."""
        return {
            "id": airing.id,
            "start_minute": airing.start_minute,
            "end_minute": airing.end_minute,
            "start_mode": airing.start_mode,
            "programme_id": airing.programme_id,
            "programme_title": airing.programme_title,
            "programme_slug": airing.programme_slug,
            "color": airing.color,
            "cover_id": airing.cover_id,
            "episode_id": airing.episode_id,
            "episode_number": airing.episode_number,
            "episode_title": airing.episode_title,
            "manual": airing.manual,
            "locked": view.locked(airing),
            "outdated": view.outdated(airing),
            "track_count": len(airing.tracks),
            "slot_ms": airing.slot_ms,
            "total_ms": airing.total_ms,
            "effective_ms": view.effective_ms(airing),
            "fit": view.fit(airing),
        }


class AiringDetailOut(AiringOut):
    """An airing with its tracks and the version of its day."""

    day_version: int
    tracks: list[EpisodeTrackOut]
    without_duration_positions: list[int]
    repeats: list[RepeatOut]

    @classmethod
    def of(cls, view: DayState, airing: Airing, playable: Container[str]) -> Self:
        """Build the response of an airing; `playable` holds the keys with audio."""
        return cls.model_validate(
            cls.values(view, airing)
            | {
                "day_version": view.day.version,
                "tracks": [
                    asdict(track) | {"position": position, "playable": track.key in playable}
                    for position, track in enumerate(airing.tracks, 1)
                ],
                "without_duration_positions": list(airing.without_duration),
                "repeats": [asdict(repeat) for repeat in airing.repeats],
            }
        )


class HoleOut(BaseModel):
    """Minutes without an airing; a blocking hole keeps the day off the air."""

    start_minute: int
    end_minute: int
    reason: HoleReason
    blocking: bool


class DayWarningOut(BaseModel):
    """What is wrong with the tracks of an airing; a blocking warning keeps the day off the air."""

    code: DayWarningCode
    airing_id: UUID
    start_minute: int
    blocking: bool


class DayOut(BaseModel):
    """A day of a channel, in minutes from midnight UTC.

    Only a `ready` day is sent; while `sent_version` is lower than `version`, the radio keeps
    playing the sent one, or its rotation without any. Airings before `editable_from` are locked.
    """

    channel_id: int
    date: date
    status: DayStatus
    version: int
    sent_version: int | None
    seed: int
    built_at: datetime
    updated_at: datetime
    updated_by: str
    editable_from: int
    airings: list[AiringOut]
    holes: list[HoleOut]
    warnings: list[DayWarningOut]

    @classmethod
    def of(cls, view: DayState) -> Self:
        """Build the response of a day."""
        day = view.day
        return cls.model_validate(
            {
                "channel_id": day.channel_id,
                "date": day.on,
                "status": day.status,
                "version": day.version,
                "sent_version": day.sent_version,
                "seed": day.seed,
                "built_at": day.built_at,
                "updated_at": day.updated_at,
                "updated_by": day.updated_by,
                "editable_from": view.editable_from,
                "airings": [AiringOut.values(view, airing) for airing in day.airings],
                "holes": [asdict(hole) | {"blocking": view.blocks(hole)} for hole in day.holes],
                "warnings": [asdict(warning) for warning in view.warnings],
            }
        )


class ChannelDayOut(BaseModel):
    """A channel and its day; null when the day was never built."""

    channel: ChannelOut
    day: DayOut | None

    @classmethod
    def of(cls, item: ChannelDay) -> Self:
        """Build the response of a channel."""
        return cls(
            channel=ChannelOut.of(item.channel),
            day=None if item.view is None else DayOut.of(item.view),
        )


class DateOut(BaseModel):
    """The days of all channels for one date; `now` is the time of the server."""

    date: date
    now: datetime
    channels: list[ChannelDayOut]

    @classmethod
    def of(cls, view: DateView) -> Self:
        """Build the response of a date."""
        return cls(
            date=view.on,
            now=view.now,
            channels=[ChannelDayOut.of(item) for item in view.channels],
        )


class DaySummaryOut(BaseModel):
    """The state of a day of a channel."""

    channel_id: int
    date: date
    status: DayStatus
    version: int
    sent_version: int | None

    @classmethod
    def of(cls, summary: DaySummary) -> Self:
        """Build the response of a day."""
        return cls(
            channel_id=summary.channel_id,
            date=summary.on,
            status=summary.status,
            version=summary.version,
            sent_version=summary.sent_version,
        )


class CalendarOut(BaseModel):
    """The days that exist, by date and channel."""

    items: list[DaySummaryOut]


class SentOut(BaseModel):
    """How many messages were queued for the radio."""

    messages: int


class AiredParams(PageParams):
    """Query parameters of the log of plays; dates are UTC and `until` is included."""

    channel_id: int | None = Field(default=None, ge=1, le=MAX_INT)
    on: date | None = Field(default=None, alias="date")
    since: date | None = None
    until: date | None = None
    track_key: str | None = Field(default=None, max_length=255, pattern=NO_NUL)

    @model_validator(mode="after")
    def one_kind_of_range(self) -> Self:
        """Take either `date` or `since` and `until`, in order."""
        if self.on is not None and (self.since is not None or self.until is not None):
            raise ValueError("give either date or since/until")
        if self.since is not None and self.until is not None and self.since > self.until:
            raise ValueError("since is after until")
        return self


class AiredProgrammeOut(BaseModel):
    """The programme of an airing."""

    title: str
    slug: str


class AiredEpisodeOut(BaseModel):
    """The episode of an airing."""

    number: int
    title: str | None


class AiredOut(BaseModel):
    """A track that went on air; programme and episode are null when the airing is unknown."""

    id: UUID
    channel_id: int
    started_at: datetime
    received_at: datetime
    airing_id: UUID | None
    track_key: str | None
    title: str
    artist: str
    programme: AiredProgrammeOut | None
    episode: AiredEpisodeOut | None

    @classmethod
    def of(cls, entry: AiredEntry) -> Self:
        """Build the response of a recorded play."""
        airing = entry.airing
        return cls.model_validate(
            asdict(entry.play)
            | {
                "received_at": entry.received_at,
                "programme": None
                if airing is None
                else {"title": airing.programme_title, "slug": airing.programme_slug},
                "episode": None
                if airing is None
                else {"number": airing.episode_number, "title": airing.episode_title},
            }
        )


class AiredPage(BaseModel):
    """One page of plays."""

    items: list[AiredOut]
    next_cursor: str | None
