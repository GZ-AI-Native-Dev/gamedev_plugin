import json
import shutil

import pytest

from ga_harness.audio._browser import KIT
from ga_harness.audio.audio_check import check_audio
from ga_harness.core.paths import HARNESS_ROOT

FIXTURE = HARNESS_ROOT / "cli/test/fixtures/audio-lake"


@pytest.fixture
def package(tmp_path):
    def make(variant):
        path = shutil.copytree(FIXTURE, tmp_path / variant)
        shutil.copyfile(KIT / "ga-audio.js", path / "game/ga-audio.js")
        entry = path / "game/index.html"
        entry.write_text(entry.read_text().replace('data-variant="healthy"', f'data-variant="{variant}"'))
        return path

    return make


def test_entry_path_with_fragment_and_query_characters(audio_browser, package):
    game = package("healthy")
    manifest_path = game / "ga.json"
    manifest = json.loads(manifest_path.read_bytes())
    entry = "game/声 音#片?色.html"
    (game / manifest["entry"]).rename(game / entry)
    manifest["entry"] = entry
    manifest_path.write_text(json.dumps(manifest), encoding="utf-8")

    report = check_audio(game, steps=0, browser=audio_browser)

    assert report["url"].endswith("/game/%E5%A3%B0%20%E9%9F%B3%23%E7%89%87%3F%E8%89%B2.html?seed=1")
    assert report["checks"]["A1.unlock"]["status"] == "PASS"


def test_missing_entry_fails_before_measuring_audio(audio_browser, package):
    game = package("healthy")
    (game / "game/index.html").unlink()

    with pytest.raises(ValueError, match=r"Cannot open audio-check entry .*index\.html\?seed=1: 404"):
        check_audio(game, steps=0, browser=audio_browser)


@pytest.mark.parametrize("variant", ["healthy", "silence", "clipping", "missing-stinger"])
def test_delivered_ceremony_silence_and_clipping(audio_browser, package, variant):
    plan = json.loads((FIXTURE / "ceremonies.json").read_text())
    report = check_audio(package(variant), steps=1, loudness_seconds=4, ceremony_plan=plan, browser=audio_browser)
    meter = report["checks"]["A7.loudness"]
    ceremonies = report["checks"]["A8.ceremonies"]
    land = next((event for event in ceremonies["routes"][0]["events"] if event["action"] == "land"), None)
    assert land, ceremonies
    print(json.dumps(dict(meter=meter, ceremonies=ceremonies)))
    assert report["pageErrors"] == []
    assert report["harness"]["contaminated"] is False
    for check in ("A1.unlock", "A2.noAutoplay"):
        assert report["checks"][check]["status"] == "PASS", report["checks"][check]
    if variant == "silence":
        assert report["checks"]["A3.coverage"]["status"] == "FAIL"
        assert meter["status"] == "FAIL"
        assert "silence" in meter["failures"]
        assert meter["samplePeakDBFS"] == "-Infinity"
    elif variant == "clipping":
        assert meter["status"] == "FAIL"
        assert "clipping" in meter["failures"]
        assert meter["samplePeakDBFS"] >= 0
        assert meter["truePeakDBTP"] > 0
    else:
        assert meter["status"] == "PASS", meter
    if variant == "missing-stinger":
        assert report["checks"]["A3.coverage"]["status"] == "PASS"
        assert ceremonies["status"] == "FAIL"
        assert land["failures"] == ["missing-stinger"]
    elif variant == "silence":
        assert land["failures"] == ["silent-output"]
    else:
        assert ceremonies["status"] == "PASS", ceremonies
        assert land["cuePeakDBFS"] > -50


@pytest.mark.parametrize(("variant", "expected"), [("healthy", "PASS"), ("mute-noop", "FAIL"), ("no-restore", "NOT_RUN")])
def test_mute_replays_the_same_terminal_cue(audio_browser, package, variant, expected):
    report = check_audio(package(variant), steps=3, browser=audio_browser)
    mute = report["checks"]["A5.mute"]
    assert report["pageErrors"] == []
    assert report["checks"]["A3.coverage"]["perKind"]["land"]["withSound"] == 1
    assert mute["sampledAction"] == "land"
    assert mute["status"] == expected, mute
    if expected == "NOT_RUN":
        assert mute["missing"] == ["muted", "unmuted"]
    else:
        assert mute["unmutedPeakDb"] > -50
        if variant == "healthy":
            assert mute["mutedPeakDb"] <= -60
        else:
            assert mute["mutedPeakDb"] > -50
    print(f"{variant}: {mute['status']}, muted {mute['mutedPeakDb']} dBFS, unmuted {mute['unmutedPeakDb']} dBFS")
