# Architecture

Feature-Sliced Design: `app` > `pages` > `widgets` > `features` > `entities` > `shared`. A layer imports only the layers below it, through their public API; ESLint (`boundaries`) and Steiger enforce this.

Entities define repository ports; HTTP adapters implement them over the client generated from `openapi/openapi.json`. `app/composition` binds them and tests replace them with fakes.

## Catalogue, programmes, and episodes

| Slice                       | Holds                                                                      |
| --------------------------- | -------------------------------------------------------------------------- |
| `entities/programme`        | Programmes and their repository                                            |
| `entities/episode`          | Episodes, their tracklists and usage, the readiness rule (as the server's) |
| `entities/catalogue`        | Read-only search of tracks, releases, tags, and labels                     |
| `entities/track`            | The track shared by the catalogue and the episodes                         |
| `entities/cover`            | Upload and address of covers                                               |
| `entities/playback`         | What is being played, `PlayButton`, the audio address                      |
| `features/search-catalogue` | `TrackPicker`: `added` keys and `onAdd(tracks)`                            |
| `features/edit-tracklist`   | `TracklistEditor`: controlled `items` and `onChange`; `appendTracks`       |
| `widgets/player-bar`        | The one audio element, mounted by the application frame                    |

`PlayButton` starts a track within the list it is given, so next and previous follow that list.

## Channels and rules

| Slice                          | Holds                                                                |
| ------------------------------ | -------------------------------------------------------------------- |
| `entities/channel`             | Channels and what restarts the stream                                |
| `entities/rule`                | Rules of days and channels, and `planWindow`/`planRepeat`            |
| `features/edit-channel`        | The panel of a channel; archiving and ordering                       |
| `features/edit-window`         | The panel of a window, saved day by day with a report of what failed |
| `features/copy-day`            | Copy of a weekday to others (one request)                            |
| `features/manage-special-date` | Creating and deleting special dates                                  |
| `widgets/channel-list`         | The channels screen                                                  |
| `widgets/week-rules`           | The rules screen                                                     |
| `shared/lib/time`              | `gapsOf`, `spansOverlap`, `formatSpan`, `formatMinutes`              |

The API saves one day per request, so a change of several days is a series of requests: the panel says which days were refused and repeating it is safe. The selected channel, view and date are in the address of `/rules`.

## The schedule

| Slice                  | Holds                                                                        |
| ---------------------- | ---------------------------------------------------------------------------- |
| `entities/day`         | Days, airings, holes; `model/clock.ts`: minutes, locks, the state of a day   |
| `features/edit-day`    | `DayEdit`: every change of a day, its request, its words, and what undoes it |
| `widgets/day-schedule` | The schedule screen: navigation, notices, the grid, the panel of an airing   |

- **Address.** `/?date=2026-12-26&channel=2`. Without a date the screen is on today and moves on at midnight; `channel` is the one shown on a phone.
- **Time.** Locks and the line of now use the clock of the server (`now` of the answer less the local clock). What is on is read from the plan; the radio does not report it here.
- **Freshness.** The date on the screen and tomorrow are read again every 15 seconds and on focus. An answer to a change is written into the cache at once.
- **Changes.** Each one is a request at the version on the screen. After any refusal the day is read again and the input stays; the messages are in `edit-day/model/messages.ts`.
- **Consequences.** `edit-day/model/consequences.ts` tells before the click what a time displaces or empties. The server decides; this only warns.
- **Undo.** `inverseOf` gives the one request that restores the day: for a swap, a time, tracks, an airing added to free time, and a deleted or replaced airing that was an unchanged copy of its episode. For anything else there is no Undo. An airing that came back counts as changed by hand.
- **Sent.** A ready day is sent with every change. `sent_version` says that the message is queued, not that the radio has it.

### Saving

Forms of programmes and episodes are saved on request (the Save key, Ctrl+S, or Cmd+S), never on their own, so that a ready episode can be rearranged without passing through draft.

`useDraft` (`shared/lib/draft`) keeps the unsaved values with the server version they started from, and copies them to `sessionStorage`: they survive a reload and an expired session. Leaving a page with unsaved values asks first. A newer server version, found on a 409 `stale_version` or a refetch, shows a notice: reload and drop the edits, or keep them and save over the newer state. Nothing is merged or dropped unasked.

A 401 from any query or mutation reads the session again, which brings up the sign-in page.

### Outside hosts

Track covers come from `i.scdn.co` and `f4.bcbits.com`, the only outside hosts in `img-src` of the CSP. `CoverImage` sends them no referrer.

## Past days and the log

| Slice                      | Holds                                                             |
| -------------------------- | ----------------------------------------------------------------- |
| `entities/aired`           | What went on air, as the radio reported it, and its repository    |
| `widgets/archive-calendar` | The days that are over by months, with the state of every channel |
| `widgets/aired-log`        | The log with its filters                                          |

- **Archive.** One request of `/days` per month, newest first. The API does not say where the days begin, so earlier months load by themselves only while the last one had days; after an empty one a key asks for the next. A past day opens on the Schedule screen.
- **Log.** `/log?channel=1&since=…&until=…&track=…`, cursor pages of `/aired`. A play without an airing is the rotation of the radio.
- **Airing link.** `/?date=…&channel=…&airing=…` opens the panel of the airing. The date is the UTC date of the play: the log does not say which day an airing belongs to.
- **On air in the panel.** For an airing that has begun. `/aired` cannot be asked for one airing, so the plays of the date are read back to its start and filtered; plays after midnight of its date are not shown.

## Session

The gateway owns the login and the session cookie. The `session` entity reads `GET /api/v1/me`:

| Response | Shown                                       |
| -------- | ------------------------------------------- |
| 200      | The requested page                          |
| 401      | Sign-in page, linking to `/auth/login?next` |
| 403      | No-access page                              |
