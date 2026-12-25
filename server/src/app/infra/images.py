import asyncio
import io
from typing import Final, final

from PIL import Image, ImageOps, UnidentifiedImageError

from app.services.covers import MAX_PIXELS, InvalidImageError, NormalizedImage

FORMATS: Final[tuple[str, ...]] = ("JPEG", "PNG", "WEBP")
MAX_LONG_SIDE: Final[int] = 2000
THUMBNAIL_SIDE: Final[int] = 320
QUALITY: Final[int] = 85
BACKGROUND: Final[tuple[int, int, int]] = (255, 255, 255)


def _decode(data: bytes) -> Image.Image:
    try:
        image = Image.open(io.BytesIO(data), formats=FORMATS)

        # The header gives the size, so an oversized image is refused before it is decoded.
        if image.width * image.height > MAX_PIXELS:
            raise InvalidImageError("The image has more than 40 million pixels")
        image.load()
    except (
        UnidentifiedImageError,
        OSError,
        SyntaxError,
        ValueError,
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
    ) as error:
        raise InvalidImageError("The file is not a readable JPEG, PNG or WebP image") from error
    return image


def _flatten(image: Image.Image) -> Image.Image:
    if image.has_transparency_data:
        rgba = image.convert("RGBA")
        flat = Image.new("RGB", rgba.size, BACKGROUND)
        flat.paste(rgba, mask=rgba.getchannel("A"))
        return flat
    return image.convert("RGB")


def _jpeg(image: Image.Image, side: int) -> tuple[bytes, int, int]:
    scaled = image.copy()
    scaled.thumbnail((side, side), Image.Resampling.LANCZOS)
    buffer = io.BytesIO()
    scaled.save(buffer, "JPEG", quality=QUALITY, optimize=True, progressive=True)
    return buffer.getvalue(), scaled.width, scaled.height


def normalize(data: bytes) -> NormalizedImage:
    """Re-encode an image as an upright RGB JPEG without metadata, with a thumbnail."""
    image = _flatten(ImageOps.exif_transpose(_decode(data)))
    # Metadata such as EXIF and colour profiles is not carried over.
    image.info.clear()
    full, width, height = _jpeg(image, MAX_LONG_SIDE)
    thumbnail, _, _ = _jpeg(image, THUMBNAIL_SIDE)
    return NormalizedImage(full, thumbnail, width, height)


@final
class PillowImages:
    """Re-encode images with Pillow off the event loop; implements `ImageProcessor`."""

    async def normalize(self, data: bytes) -> NormalizedImage:
        """Return the image as JPEG, or raise `InvalidImageError`."""
        return await asyncio.to_thread(normalize, data)
