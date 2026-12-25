from typing import Final

from prometheus_client import Counter, Gauge, Histogram

HTTP_REQUESTS: Final[Counter] = Counter(
    "app_http_requests_total",
    "HTTP requests by method, route and status",
    ["method", "route", "status"],
)
HTTP_DURATION: Final[Histogram] = Histogram(
    "app_http_request_duration_seconds",
    "HTTP request duration by method and route",
    ["method", "route"],
)
HTTP_IN_PROGRESS: Final[Gauge] = Gauge(
    "app_http_requests_in_progress",
    "HTTP requests currently being handled",
)
STORAGE_AVAILABLE: Final[Gauge] = Gauge(
    "app_storage_available",
    "Whether a configured storage backend passed its latest readiness probe",
    ["backend"],
)
TOMORROW_READY: Final[Gauge] = Gauge(
    "uyecast_tomorrow_ready",
    "Whether the channel's day for tomorrow (UTC) is built, complete and sent",
    ["channel"],
)
BROKER_CONNECTED: Final[Gauge] = Gauge(
    "uyecast_broker_connected",
    "Whether the broker connection is up; 0 also when no broker is configured",
)
OUTBOX_OLDEST_AGE: Final[Gauge] = Gauge(
    "uyecast_outbox_oldest_age_seconds",
    "How long the oldest unpublished message has waited; 0 when there is none",
)
OUTBOX_PUBLISHED: Final[Counter] = Counter(
    "uyecast_outbox_published_total",
    "Messages that the broker confirmed",
)
OUTBOX_FAILED: Final[Counter] = Counter(
    "uyecast_outbox_failed_total",
    "Publish attempts that failed: `broker` is retried, `poison` is set aside",
    ["reason"],
)
AIRED_CONSUMED: Final[Counter] = Counter(
    "uyecast_aired_consumed_total",
    "Deliveries of `aired` messages by result: stored, duplicate, rejected or retried",
    ["result"],
)
