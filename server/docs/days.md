# Days

A day is what one channel airs on one UTC date: airings in minutes from midnight. Each airing holds
a copy of its episode. All endpoints are under `/api/v1` and need the `editor` role; `{day}` stands
for `/channels/{id}/days/{date}`.

| Path | Methods | Notes |
| --- | --- | --- |
| `/days?since&until` | GET | status and versions of the built days, at most 400 dates |
| `/days/{date}` | GET | every channel with its day or null, and the server's `now` |
| `/days/send` | POST | send the channel list and the ready days from today on again |
| `{day}` | GET, POST | POST builds the day, from today up to 14 days ahead |
| `{day}/rebuild` | POST | `{version, keep_manual}`: draw again with a new seed |
| `{day}/airings` | POST | `{version, episode_id, start_minute, end_minute, replaces}` |
| `{day}/airings/{id}` | GET, PUT, DELETE | GET has the tracks; PUT sets the times and the start mode |
| `{day}/airings/{id}/swap` | POST | `{version, with_airing_id}` |
| `{day}/airings/{id}/episode` | PUT | `{version, episode_id}`: another episode in the slot |
| `{day}/airings/{id}/tracks` | PUT | `{version, keys}`: the tracks of this airing only |
| `{day}/airings/{id}/refresh` | POST | `{version}`: copy the episode again |

Every change takes the version of the day (409 `stale_version`), raises it by one and answers with
the whole day.

## Building

The daily job builds tomorrow for every active channel at `UYECAST_SCHEDULE__DAILY_AT`; every run,
also the one at startup, builds today if it is missing and, past that time, tomorrow. An existing
day is never built again by itself.

`day_builder.build_day` is a pure function: equal sources, date and seed give an equal day. For
each window in turn it

1. drops the programmes that are archived or have no ready episode that is rested. `rest_days`
   counts dates before and after on the same channel: with 1 an episode airs once a day, with 7 it
   may return on the same weekday;
2. draws one of the rest by weight;
3. picks its episode: any (`random`), the highest number (`newest`), or the next number after the
   last one scheduled on the channel before the window, starting over at the end (`in_order`).

Minutes without an airing are holes:

| Reason | Meaning |
| --- | --- |
| `uncovered` | no window |
| `no_episode` | a window that no episode could fill |
| `missed` | a window that had already begun when the day was built or rebuilt |
| `removed` | an edit left the time empty |

## Ready and sent

A day is `ready` when no hole blocks it and the tracks of every airing can go on air: at least one
track, all durations known, at most 5 minutes shorter than the slot by their raw length. Otherwise
it is `incomplete`; the holes and warnings with `blocking` say why (`no_tracks`,
`unknown_durations`, `too_short`).

The warning `short_with_crossfade` never blocks: the crossfades of the channel alone make the
airing more than 5 minutes shorter than its slot, and white noise fills the rest.

Each ready version is put into the outbox in the transaction that makes it. An incomplete one is
not sent: the radio keeps `sent_version`, or plays its rotation when that is null.

`missed` holes, and holes and airings whose time has passed, do not block a day: nobody can fill
them any more, and the rest of the day should be heard. The message then lacks that time. A day
does not become ready just because a hole has passed; that takes an edit or `/days/send`.

## Editing

- What has started, or starts within 60 seconds, is locked (409 `airing_locked`), and a rebuild
  leaves it as it is. Days before today are read-only (409 `day_read_only`).
- An edited airing is `manual`; a rebuild keeps it unless `keep_manual` is false. A window that a
  kept airing touches stays unused.
- An insertion lasts as long as its programme unless `end_minute` is given. If other airings are in
  the way and `replaces` does not name them, the answer is 409 `airings_overlap` with the list.
- A swap exchanges two airings; when their lengths differ, those between them shift.
- Another episode keeps the slot and its times. An episode of another programme brings the start
  mode of its programme.
- New airings need a ready episode of an active programme (409 `episode_is_draft`,
  `programme_archived`). Archived channels have no builds or edits (409 `channel_archived`).

## Copies

Changes to rules, programmes and episodes never change a built day. `outdated` marks an airing
whose episode has changed since. Archiving a programme, deleting an episode, and deleting a
programme without episodes are allowed even if a future day airs them: the airing keeps its copy
and airs, and its `episode_id` or `programme_id` becomes null.

## Outbox

`SqlStore.outbox` holds the messages to uyeradio ([contracts](../../docs/contracts/README.md)).
`pending(limit)` locks the oldest unpublished ones, skipping those another process holds;
`mark_published` and `mark_failed` record the attempt in the same transaction. Every version is a
row of its own; a receiver ignores the older ones. Sending again repeats the current versions, so
it only helps a receiver that has lost them. Nothing deletes old rows. The seeded channel list is
not in the outbox until a channel changes or `/days/send` is called.
