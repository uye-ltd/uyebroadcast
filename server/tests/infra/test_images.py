from io import BytesIO

import pytest
from PIL import Image

from app.infra.images import normalize
from app.services.covers import InvalidImageError
from tests.api.conftest import picture


def test_exif_rotation_is_applied_and_metadata_dropped() -> None:
    buffer = BytesIO()
    exif = Image.Exif()
    exif[0x0112] = 6  # Rotate 90 degrees.
    exif[0x010E] = "where this was taken"
    Image.new("RGB", (60, 20)).save(buffer, "JPEG", exif=exif)

    result = normalize(buffer.getvalue())

    assert (result.width, result.height) == (20, 60)
    assert not Image.open(BytesIO(result.image)).getexif()


@pytest.mark.parametrize("kind", ["JPEG", "PNG", "WEBP"])
def test_accepted_formats(kind: str) -> None:
    assert normalize(picture(kind=kind)).width == 40


@pytest.mark.parametrize(
    "data",
    [
        b"",
        picture(kind="GIF"),
        picture()[:40],
        picture((7000, 6000), mode="1"),
        picture((10000, 9000), mode="1"),
    ],
    ids=["empty", "gif", "truncated", "too-many-pixels", "bomb"],
)
def test_refused_images(data: bytes) -> None:
    with pytest.raises(InvalidImageError):
        normalize(data)
