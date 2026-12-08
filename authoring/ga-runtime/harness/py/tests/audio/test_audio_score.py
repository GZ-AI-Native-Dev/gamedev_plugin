import json
import shutil
from copy import deepcopy

from ga_harness.audio._browser import KIT, render_page
from ga_harness.audio.audio_check import check_audio
from ga_harness.audio.music_check import validate_music
from ga_harness.core.paths import HARNESS_ROOT

FIXTURE = HARNESS_ROOT / "cli/test/fixtures/audio-score"


def _fixture_json(name):
    return json.loads((FIXTURE / name).read_text())


def test_cue_sheet_covers_public_phases_score_states_and_routes(audio_browser):
    plan = _fixture_json("design/music-cues.json")
    levels = _fixture_json("design/levels.json")
    with audio_browser.new_context() as context, render_page(KIT, "/ga-score.mjs", context) as score:
        assert validate_music(score, plan, levels) == []
        incomplete = deepcopy(plan)
        del incomplete["states"]["crisis"], incomplete["phases"]["strike"]
        incomplete["routes"].pop()
        problems = validate_music(score, incomplete, levels)
        assert "Missing cue for states.crisis" in problems
        assert "Missing cue for phases.strike" in problems
        assert 'No music route visits state "loss"' in problems


def test_audible_score_routes_and_crossfade_schedule(audio_browser, tmp_path):
    package = shutil.copytree(FIXTURE, tmp_path / "score")
    for name in ("ga-audio.js", "ga-score.mjs", "compose-score.mjs"):
        shutil.copyfile(KIT / name, package / "game" / name)
    shutil.copytree(KIT / "vendor", package / "game/vendor")
    music = _fixture_json("design/music-cues.json")
    ceremonies = _fixture_json("ceremonies.json")

    def run():
        report = check_audio(package, steps=0, browser=audio_browser, music_plan=music, ceremony_plan=ceremonies)
        assert report["pageErrors"] == []
        assert report["checks"]["A1.unlock"]["status"] == "PASS"
        assert report["checks"]["A2.noAutoplay"]["status"] == "PASS"
        assert report["checks"]["A8.ceremonies"]["status"] == "PASS", report["checks"]["A8.ceremonies"]
        return report["checks"]["A9.music"]

    healthy = run()
    assert healthy["status"] == "PASS", healthy
    edges = [edge for route in healthy["routes"] for edge in route["transitions"]]
    assert len(edges) == 13
    assert all(edge["fadeSeconds"] == .25 for edge in edges)
    assert any(edge["from"] == "crisis" and edge["to"] == "explore" for edge in edges)
    assert all(visit["cuePeakDBFS"] > -50 for route in healthy["routes"] for visit in route["visits"])
    print(f"healthy: {len(edges)} audible crossfades, both ending stingers verified")
    entry = package / "game/ga-score.mjs"
    entry.write_text(entry.read_text()
                     .replace("start(requested, at, barIndex, false);", "start(requested, at + 0.125, barIndex, false);")
                     .replace("outgoing.mix.gain.linearRampToValueAtTime(0, at + fade);",
                              "outgoing.mix.gain.setValueAtTime(0, at + fade);"))
    broken = run()
    assert broken["status"] == "FAIL"
    assert any({"off-bar", "missing-crossfade"} <= set(edge["failures"])
               for edge in broken["routes"][0]["transitions"]), broken
    print("mutated: off-bar and missing-crossfade detected")
