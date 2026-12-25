# Message contracts

uyecast and uyeradio talk through RabbitMQ. This directory is the source of the contract; uyeradio keeps a copy. Change both in one task, and make a new schema version for an incompatible change.

| Exchange (topic, durable) | Routing key | Schema | Consumer queue (durable) |
|---|---|---|---|
| `uyecast` | `day.<channel_id>` | `day.v1.schema.json` | `uyeradio.schedule` |
| `uyecast` | `channels` | `channels.v1.schema.json` | `uyeradio.schedule` |
| `uyeradio` | `aired.<channel_id>` | `aired.v1.schema.json` | `uyecast.aired` |

## Rules

- Both sides declare the topology, identically: queues are durable classic queues with the arguments `x-dead-letter-exchange: ""` and `x-dead-letter-routing-key: <queue>.dlq`. The queue `<queue>.dlq` is durable and has no arguments.
- Messages are persistent JSON (`content_type: application/json`) and are published with confirms and the mandatory flag. Delivery is at least once.
- A day and the channel list are full snapshots. A receiver applies only a version higher than the stored one, per channel and date for days.
- The airings of a day are ordered, do not overlap and cover 00:00–24:00 UTC. `ends_at` of the last one is midnight of the next day.
- Tracks play in order. Their total length may exceed the slot, which cuts the tail, or be up to five minutes shorter, which leaves white noise until the next airing.
- `start_mode` says how an airing begins: `soft` after the current track, `hard` at the exact second.
- An airing does not change from one minute before its start.
- `aired` is an append-only log. `id` identifies a play, so a repeated message changes nothing. `airing_id` and `track_key` are null for music outside the schedule.

## Demo audio

Until a mapping of catalogue tracks to files exists, both applications pick a demo file the same way: sort the `*.mp3` names of the demo directory and take the one at `int(sha256(key)) mod count`, where the digest is read as a big-endian integer of the UTF-8 key.
