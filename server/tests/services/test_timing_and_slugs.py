import pytest

from app.services.slugs import slugify, unique_slug
from app.services.timing import can_be_ready, fit_of


@pytest.mark.parametrize(
    ("total", "fit"),
    [
        (600_001, "ok"),
        (600_000, "ok"),
        (599_999, "short_with_noise"),
        (300_000, "short_with_noise"),
        (299_999, "too_short"),
    ],
)
def test_fit_boundaries(total: int, fit: str) -> None:
    assert fit_of(total, 600_000) == fit


def test_an_empty_tracklist_is_never_ready() -> None:
    assert not can_be_ready(0, 0, 0, 60_000)
    assert can_be_ready(1, 0, 1, 60_000)


def test_slugs() -> None:
    assert slugify("Café & Ночь") == "cafe-and-noch"
    assert len(slugify("a" * 100)) == 58
    assert unique_slug("a", {"a", "a-2"}) == "a-3"
