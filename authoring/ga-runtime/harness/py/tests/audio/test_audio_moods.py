import json
import math
import subprocess
import sys
from pathlib import Path

import numpy as np
import pytest

from ga_harness.audio.loudness import RATE
from ga_harness.audio._browser import SKILL, render_page
from ga_harness.audio.stage import stage_mood
from ga_harness.core.paths import REPO_ROOT


def test_music_ducks_for_voice_and_stingers_and_then_recovers(audio_browser):
    with render_page(SKILL, "/packs/audition/cozy.html", audio_browser) as page:
        samples = np.asarray(page.evaluate(Path(__file__).with_name("mixer.js").read_text()))

    def carrier(at):
        start, stop = round(at * RATE), round((at + .2) * RATE)
        return abs(samples[start:stop] @ np.exp(2j * np.pi * 180 * np.arange(start, stop) / RATE))

    before = carrier(.35)
    mix = {label: 20 * math.log10(carrier(at) / before)
           for label, at in zip(("before", "voice", "overlap", "after"), (1.13, 1.55, 2, 3.55))}
    print(mix)
    assert abs(mix["before"]) < .25
    assert abs(mix["voice"] + 7) < .4
    assert abs(mix["overlap"] + 15) < .4
    assert abs(mix["after"]) < .25


def test_stage_copies_one_mood_and_keeps_existing_assets(tmp_path):
    game = tmp_path / "game"
    assets = game / "assets"
    assets.mkdir(parents=True)
    (game / "index.html").write_text("<!doctype html>")
    (assets / "own.txt").write_text("existing asset")
    manifest = assets / "manifest.json"
    manifest.write_text(json.dumps({"version": 1, "assets": [
        {"path": "own.txt", "kind": "reference", "source": {"kind": "made", "license": "own"}},
    ]}))

    def stage(mood, *, check=True):
        return subprocess.run([sys.executable, "-m", "ga_harness.audio.stage", mood, game],
                              check=check, capture_output=True, text=True)

    assert json.loads(stage("cozy").stdout) == {"mood": "cozy", "family": "rpg-audio", "files": 19}
    first = manifest.read_bytes()
    stage("cozy")
    assert manifest.read_bytes() == first
    conflict = stage("noir", check=False)
    assert conflict.returncode != 0 and "different audio mood" in conflict.stderr
    assert manifest.read_bytes() == first
    check = """
        import { join } from 'node:path';
        import { checkManifest } from './harness/cli/lib/assets.mjs';
        const result = checkManifest({ manifest: { art: { line: 'code' } },
          path: (...parts) => join(process.argv[1], ...parts) });
        console.log(JSON.stringify(result));
    """
    result = json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e", check, tmp_path], cwd=REPO_ROOT))
    assert result["problems"] == []
    assert result["stats"]["files"] == 6


@pytest.mark.parametrize(("problem", "message"), [
    ("index.html", "regular file"),
    ("assets", "real audio directory"),
    ("assets/manifest.json", "regular file"),
    ("assets/.fetch-lock", "already in progress"),
    ("audio/kit", "real audio directory"),
])
def test_stage_rejects_linked_paths_and_active_writer(tmp_path, problem, message):
    game = tmp_path / "game"
    game.mkdir()
    outside = tmp_path / "outside"
    outside.mkdir()
    (outside / "existing").write_text("untouched")
    if problem != "index.html":
        (game / "index.html").write_text("<!doctype html>")
    path = game / problem
    path.parent.mkdir(parents=True, exist_ok=True)
    path.symlink_to(outside if problem in ("assets", "audio/kit") else outside / "existing")
    with pytest.raises(ValueError, match=message):
        stage_mood("cozy", game)
    assert list(outside.iterdir()) == [outside / "existing"]
    assert (outside / "existing").read_text() == "untouched"
    assert path.is_symlink()
    if problem not in ("assets", "assets/.fetch-lock"):
        assert not (game / "assets/.fetch-lock").exists()


def test_stage_rolls_back_if_a_local_file_appears_during_publish(tmp_path, monkeypatch):
    import os

    game = tmp_path / "game"
    game.mkdir()
    (game / "index.html").write_text("<!doctype html>")
    link = os.link

    def racing_link(source, destination):
        if destination.name == "Tone.js":
            assert not (game / "audio/packs/selection.json").exists()
            destination.write_bytes(b"concurrent file")
        link(source, destination)

    monkeypatch.setattr(os, "link", racing_link)
    with pytest.raises(FileExistsError):
        stage_mood("cozy", game)
    assert {path.relative_to(game).as_posix(): path.read_bytes()
            for path in game.rglob("*") if path.is_file()} == {
        "index.html": b"<!doctype html>", "audio/kit/vendor/tone/Tone.js": b"concurrent file",
    }
