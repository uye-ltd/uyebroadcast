# Programmes, episodes, channels and rules

A programme holds episodes; an episode is an ordered tracklist. A channel's rules say which
programmes may air when; [days](days.md) are built from them. All endpoints are under `/api/v1` and
need the `editor` role.

## Endpoints

| Path | Methods | Notes |
| --- | --- | --- |
| `/covers` | POST | multipart `file`: JPEG, PNG or WebP, at most 10 MiB and 40 million pixels |
| `/covers/{id}/image`, `/covers/{id}/thumbnail` | GET | JPEG with `ETag`, immutable in the private cache |
| `/programmes` | GET, POST | filters `q`, `archived`; `cursor`, `limit` |
| `/programmes/{id}` | GET, PUT, DELETE | PUT and DELETE take `version` |
| `/programmes/{id}/archive`, `/unarchive` | POST | |
| `/episodes` | GET, POST | filters `programme_id`, `status`, `q`; newest first |
| `/episodes/{id}` | GET, PUT, DELETE | PUT sets number, title, description, cover and status |
| `/episodes/{id}/tracks` | PUT | `{version, keys}`: the whole ordered tracklist |
| `/episodes/{id}/releases` | POST | `{version, source, release_key}`: append a release |
| `/episodes/{id}/usage` | GET | other episodes that hold the same keys |
| `/channels` | GET, POST | filter `archived` |
| `/channels/{id}` | GET, PUT | no delete |
| `/channels/{id}/archive`, `/unarchive` | POST | |
| `/channels/{id}/rules` | GET | seven weekdays and the special dates from `since` on |
| `/channels/{id}/weekdays/{weekday}` | PUT | `{version, windows}`; 0 is Monday |
| `/channels/{id}/weekdays/{weekday}/copy` | POST | `{version, targets: [{weekday, version}]}` |
| `/channels/{id}/dates/{date}` | POST, PUT, DELETE | POST `{copy_template}` creates the date |

A change at an old `version` answers 409 `stale_version`. A weekday that was never saved has
version 0.

## Covers

Covers are re-encoded as JPEG (longer side at most 2000 px, thumbnail 320 px) without metadata and
stored in Postgres. The daily job deletes covers older than a day that nothing refers to.

## Episodes

The server copies each track from the catalogue when its key is first added to an episode, and
keeps that copy. A reorder therefore works while the catalogue is down; only new keys need it
(503 `catalogue_unavailable`), and unknown ones answer 422 `unknown_tracks` with `errors`.

`fit` compares the known durations with the slot: `ok` (a longer tracklist is cut),
`short_with_noise` (at most 5 minutes short, white noise at the end) or `too_short`. An episode can
be `ready` with at least one track, every duration known and `fit` other than `too_short`. A change
that breaks this is kept and returns the episode to `draft`: the tracklist response has
`demoted: true`, and a programme's new duration lists `demoted_episodes`.

An episode has no channel, so its `fit` leaves out the crossfade. On a channel with
`crossfade_seconds` every transition inside an airing shortens it by that much: `effective_ms =
total_ms - (tracks - 1) * crossfade_seconds * 1000`. Airings show both lengths, and their `fit`
uses the effective one. See [days](days.md#ready-and-sent).

## Channels

IDs are part of the [message contracts](../../docs/contracts/README.md): channels are archived,
never deleted. Every change of a channel puts the list of the active channels into the outbox; its
version is the sum of the versions of all channels. The migration seeds 1 `traumprinz` and 2
`yurets` from uyeradio. The message's
`crossfade` is `crossfade_seconds > 0`; uyeradio itself fixes the length of its fade.

## Rules

Each weekday and each special date is saved as a whole. A special date replaces the weekday's
template. A window is as long as each of its programmes, windows of a day do not overlap, and the
weights of a window add up to 100. Postgres enforces all three (an exclusion constraint, a composite
foreign key and a deferred trigger), so a programme's duration cannot change while a window lists
it (409 `programme_duration_locked`).

`gaps` and `warnings` (`programme_archived`, `no_ready_episodes`) do not block saving. Changing
rules never changes days that are already built: a day keeps its own copy.
