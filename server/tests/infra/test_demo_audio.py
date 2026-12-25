import hashlib
from pathlib import Path

import pytest

from app.infra.demo_audio import DemoAudio


async def test_the_key_chooses_a_file_by_its_hash(tmp_path: Path) -> None:
    for name in ("b.mp3", "a.mp3", "c.mp3", "notes.txt"):
        (tmp_path / name).write_bytes(b"x")
    (tmp_path / "folder.mp3").mkdir()
    keys = [f"spotify:{number}" for number in range(20)]

    found = await DemoAudio(tmp_path).find(keys)

    names = ["a.mp3", "b.mp3", "c.mp3"]
    for key in keys:
        digest = int.from_bytes(hashlib.sha256(key.encode()).digest(), "big")
        assert found[key] == tmp_path / names[digest % 3]


@pytest.mark.parametrize("directory", [None, "empty", "missing"])
async def test_there_is_no_audio_without_files(tmp_path: Path, directory: str | None) -> None:
    (tmp_path / "empty").mkdir()

    audio = DemoAudio(None if directory is None else tmp_path / directory)

    assert await audio.find(["spotify:a"]) == {}
