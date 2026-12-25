import re
import unicodedata
from collections.abc import Container, Mapping
from typing import Final

# The length the message contracts allow.
MAX_SLUG_LENGTH: Final[int] = 64
SLUG_PATTERN: Final[str] = r"^[a-z0-9]+(-[a-z0-9]+)*$"

# Room left for a collision suffix such as `-99999`.
BASE_LENGTH: Final[int] = MAX_SLUG_LENGTH - 6

# Letters that Unicode decomposition does not reduce to ASCII.
TRANSLITERATION: Final[Mapping[str, str]] = {
    "а": "a",
    "б": "b",
    "в": "v",
    "г": "g",
    "д": "d",
    "е": "e",
    "ё": "e",
    "ж": "zh",
    "з": "z",
    "и": "i",
    "й": "y",
    "к": "k",
    "л": "l",
    "м": "m",
    "н": "n",
    "о": "o",
    "п": "p",
    "р": "r",
    "с": "s",
    "т": "t",
    "у": "u",
    "ф": "f",
    "х": "kh",
    "ц": "ts",
    "ч": "ch",
    "ш": "sh",
    "щ": "shch",
    "ъ": "",
    "ы": "y",
    "ь": "",
    "э": "e",
    "ю": "yu",
    "я": "ya",
    "є": "ye",
    "і": "i",
    "ї": "yi",
    "ґ": "g",
    "ў": "u",
    "ß": "ss",
    "æ": "ae",
    "œ": "oe",
    "ø": "o",
    "đ": "d",
    "ð": "d",
    "ł": "l",
    "þ": "th",
    "ı": "i",
    "&": " and ",
}
NOT_ALPHANUMERIC: Final[re.Pattern[str]] = re.compile(r"[^a-z0-9]+")


def slugify(text: str) -> str:
    """Transliterate text to lowercase ASCII words joined by hyphens; empty when nothing is left."""
    lowered = "".join(TRANSLITERATION.get(char, char) for char in text.casefold())
    ascii_text = unicodedata.normalize("NFKD", lowered).encode("ascii", "ignore").decode("ascii")
    slug = NOT_ALPHANUMERIC.sub("-", ascii_text).strip("-")
    return slug[:BASE_LENGTH].rstrip("-")


def unique_slug(base: str, taken: Container[str]) -> str:
    """Return the base, or the base with the lowest free suffix from `-2`."""
    if base not in taken:
        return base
    number = 2
    while f"{base}-{number}" in taken:
        number += 1
    return f"{base}-{number}"
