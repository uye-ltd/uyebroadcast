from collections.abc import Callable
from datetime import datetime
from typing import Final, Literal

# Tells the current time in UTC.
type Clock = Callable[[], datetime]

type Fit = Literal["ok", "short_with_noise", "too_short"]

# An episode may be this much shorter than its slot; white noise fills the end.
NOISE_LIMIT_MS: Final[int] = 5 * 60 * 1000
MINUTE_MS: Final[int] = 60 * 1000


def slot_ms(duration_minutes: int) -> int:
    """Return the length of a slot in milliseconds."""
    return duration_minutes * MINUTE_MS


def fit_of(total_ms: int, slot: int) -> Fit:
    """Compare the total length of tracks with the slot; a longer tracklist is cut."""
    if total_ms >= slot:
        return "ok"
    return "short_with_noise" if total_ms >= slot - NOISE_LIMIT_MS else "too_short"


def effective_ms(total_ms: int, track_count: int, crossfade_seconds: int) -> int:
    """Return how long tracks last on air, where each one overlaps the next by the crossfade."""
    return max(total_ms - max(track_count - 1, 0) * crossfade_seconds * 1000, 0)


def can_be_ready(track_count: int, without_duration: int, total_ms: int, slot: int) -> bool:
    """Report whether an episode with these tracks may go on air."""
    return track_count > 0 and without_duration == 0 and fit_of(total_ms, slot) != "too_short"
