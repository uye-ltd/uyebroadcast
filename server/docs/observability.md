# Observability and HTTP behavior

Each request has a UUID `X-Request-ID`: a valid incoming one is kept, anything else is replaced.
Responses carry `X-Content-Type-Options`, `X-Frame-Options` and `Referrer-Policy`; HSTS belongs to
the reverse proxy. The access log holds method, route template, status, duration and client; probes
and `/metrics` are not logged. With tracing on, records carry `trace_id` and `span_id`.

| Metric | Meaning |
| --- | --- |
| `app_http_requests_total` | Completed requests by method, route template and status |
| `app_http_request_duration_seconds` | Latency by method and route template |
| `app_http_requests_in_progress` | Requests being handled |
| `app_storage_available` | Latest probe by `backend` (`postgres`, `catalogue`): 1 up, 0 down |
| `uyecast_tomorrow_ready` | By `channel` (the slug of every active channel): 1 when its [day](days.md) for tomorrow, in UTC, is built, complete and sent, else 0 |
| `uyecast_broker_connected` | 1 while the broker connection is up, else 0, also when no broker is configured |
| `uyecast_outbox_oldest_age_seconds` | How long the oldest unpublished message has waited, read at each scrape; 0 when there is none |
| `uyecast_outbox_published_total` | Messages the broker confirmed |
| `uyecast_outbox_failed_total` | By `reason`: `broker` (retried), `poison` (set aside, needs attention) |
| `uyecast_aired_consumed_total` | By `result`: `stored`, `duplicate`, `rejected`, `retried` |

Without `UYECAST_BROKER__URL` nothing reaches uyeradio, so the gauges report just that and the alerts
fire; `/ready` says `disabled`.

`uyecast_tomorrow_ready` is read from the database at each scrape. It is 0 from midnight until the
daily build, and keeps its last values while the database is down.

The reverse proxy must block public access to `/metrics`. Set `UYECAST_OTLP_ENDPOINT` to an
OTLP/HTTP trace URL to trace requests.
