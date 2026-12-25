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

### Saving

Forms of programmes and episodes are saved on request (the Save key, Ctrl+S, or Cmd+S), never on their own, so that a ready episode can be rearranged without passing through draft.

`useDraft` (`shared/lib/draft`) keeps the unsaved values with the server version they started from, and copies them to `sessionStorage`: they survive a reload and an expired session. Leaving a page with unsaved values asks first. A newer server version, found on a 409 `stale_version` or a refetch, shows a notice: reload and drop the edits, or keep them and save over the newer state. Nothing is merged or dropped unasked.

A 401 from any query or mutation reads the session again, which brings up the sign-in page.

### Outside hosts

Track covers come from `i.scdn.co` and `f4.bcbits.com`, the only outside hosts in `img-src` of the CSP. `CoverImage` sends them no referrer.

## Session

The gateway owns the login and the session cookie. The `session` entity reads `GET /api/v1/me`:

| Response | Shown                                       |
| -------- | ------------------------------------------- |
| 200      | The requested page                          |
| 401      | Sign-in page, linking to `/auth/login?next` |
| 403      | No-access page                              |
