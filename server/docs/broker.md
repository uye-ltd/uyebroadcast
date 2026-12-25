# Exchange with uyeradio

The messages and the topology are the [contract](../../docs/contracts/README.md). The exchange runs
only with `UYECAST_BROKER__URL`; `/ready` reports `broker` as `ok`, `unavailable` or `disabled` and
never fails because of it.

## Connection

A background task connects, declares the exchanges, the queues of both sides with their
dead-letter queues and the bindings, then publishes and consumes. When the connection or a channel
closes, it starts over after 0.5 s, doubling up to 30 s. Requests never wait for the broker.

## Publishing

- A commit that added a message wakes the publisher; it also looks every 5 s for the messages of
  other instances.
- One instance at a time publishes (a Postgres advisory lock), taking the oldest message of each
  routing key, so the order within a key holds.
- Messages are persistent and mandatory, and count as published once the broker confirms them. A
  crash between the confirm and the commit sends a message again.
- A returned, refused or unsent message stays pending with `attempts` and `last_error`, holds back
  the later ones of its key, and is retried with the same backoff. The topology is declared again.
- A payload that can never be sent (not JSON, or over 16 MiB) is set aside: `set_aside_at` is set,
  an error is logged, `uyecast_outbox_failed_total{reason="poison"}` grows, and its key goes on.
  Fix the cause, then `/days/send` sends the current snapshots.

During an outage edits and builds work as usual and messages wait in `outbox`.

## Aired tracks

`uyecast.aired` is read with a prefetch of 20, one message at a time. A valid message is stored in
`aired_tracks` once per play `id` and acknowledged after the commit. A message that does not match
`aired.v1.schema.json`, has a time without `Z`, or cannot be stored is rejected to
`uyecast.aired.dlq`. While the database is down the message goes back to the queue after a growing
wait.

`GET /api/v1/aired` (role `editor`) lists plays, newest first: `channel_id`, `date` or
`since`/`until` (UTC dates, inclusive), `track_key`, `cursor`, `limit`. Programme and episode are
null when the airing is unknown.
