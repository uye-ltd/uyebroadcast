# Catalogue and audio

The server reads the track catalogue of uyecat through its `published` schema only, on a second
connection (`UYECAST_CATALOG__URL`). `tests/published.sql` is a copy of that contract for tests.

## Availability

The catalogue is optional. Unset or unreachable, the server starts, `/ready` stays 200 and shows
`"catalogue": "disabled"` or `"unavailable"`, and only `/api/v1/catalogue/*` answers 503
`catalogue_unavailable`. Every query runs in a read-only transaction with a local statement
timeout (`UYECAST_CATALOG__STATEMENT_TIMEOUT`), which works behind PgBouncer in transaction mode.

## Endpoints

All need the `editor` role.

| Path under `/api/v1` | Parameters |
| --- | --- |
| `/catalogue/tracks` | `q`, `tags`, `label_keys` (repeatable; any of each list matches), `year_from`, `year_to`, `duration_min_ms`, `duration_max_ms`, `cursor`, `limit` |
| `/catalogue/releases` | `q`, `year`, `label`, `main_only` (default true), `cursor`, `limit` |
| `/catalogue/releases/{source}/{release_key}` | |
| `/catalogue/facets` | `kind` (`tag` or `label`), `q`, `limit` |
| `/audio/{key}` | GET and HEAD, with HTTP Range |

A track key is `<source>:<source_key>`, such as `spotify:ID` or `bandcamp:track:ID`. `track_id`
may change when the catalogue is rebuilt; use it for repeat warnings only.

A release lists each recording once, at its first position: a source may list one recording at
several positions (market substitutes). `incomplete` means `track_count < total_tracks`.

## Search order

`q` matches word beginnings through `published.search_query`. The catalogue holds about a million
tracks, and a short prefix matches a large part of them, so ranking every match is too slow.
At most 5000 matches are ranked (`CANDIDATES` in `src/app/infra/catalogue.py`), chosen
deterministically: the newest `track_id`s for tracks, the first keys for releases. The planner
reads the primary key for common words and the text index for rare ones. Matches beyond the cap
are not reachable; a longer `q` or a filter narrows the search. Results are ordered by
`ts_rank`, then key, and the cursor holds both.

Without `q`, tracks come by descending `track_id` and releases by key. Cursors are opaque and
belong to one kind of search.

## Demo audio

Until tracks are mapped to real files, `TrackAudio` (`src/app/services/audio.py`) is implemented
by `DemoAudio`: the files of `UYECAST_DEMO_AUDIO_DIR`, chosen by the
[shared rule](../../docs/contracts/README.md#demo-audio). Without the directory nothing is
playable. Containers need the directory mounted into the server.
