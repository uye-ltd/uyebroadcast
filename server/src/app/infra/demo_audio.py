import asyncio
import hashlib
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import final

import structlog

logger = structlog.get_logger()


@final
class DemoAudio:
    """Stand in test files for real audio; implements `TrackAudio`.

    The choice is the "Demo audio" rule of docs/contracts/README.md, shared with uyeradio.
    """

    def __init__(self, directory: Path | None) -> None:
        self._directory = directory

    async def find(self, keys: Sequence[str]) -> Mapping[str, Path]:
        """Pick a demo file for every key; none without a directory of mp3 files."""
        files = await asyncio.to_thread(self._files)
        if not files:
            return {}
        return {
            key: files[int.from_bytes(hashlib.sha256(key.encode()).digest()) % len(files)]
            for key in keys
        }

    def _files(self) -> list[Path]:
        if self._directory is None:
            return []
        try:
            found = [path for path in self._directory.iterdir() if path.suffix == ".mp3"]
            return sorted((path for path in found if path.is_file()), key=lambda path: path.name)
        except OSError:
            logger.warning("demo_audio_unreadable", exc_info=True)
            return []
