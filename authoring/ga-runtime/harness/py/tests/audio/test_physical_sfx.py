from collections import defaultdict

import numpy as np

from ga_harness.audio._browser import SKILL, decode, driver, render_page
from ga_harness.audio.loudness import momentary_max, true_peak
from ga_harness.audio.physical_audition import write_audition


def _momentary(channels, rate):
    pad = max(0, rate // 2 - channels.shape[1])
    return momentary_max(np.pad(channels, ((0, 0), (0, pad))), rate)


def test_three_deterministic_takes_per_cue_leave_headroom(audio_browser):
    with render_page(SKILL / "extensions/physical-sfx", "/recipes.mjs", audio_browser) as page:
        render = driver(page, "takes")
        assert render == driver(page, "takes")
        rate, cues = render["sampleRate"], render["cues"]
        grouped = defaultdict(list)
        for take in render["takes"]:
            grouped[take["id"]].append(take)
        for cue, recipe in cues.items():
            assert len(recipe["takes"]) == 3
        foreground, levels = [], {}
        for cue, takes in grouped.items():
            readings, first_channels = [], []
            for take in takes:
                channels = decode(take["channels"])
                onsets = []
                for channel in channels:
                    assert channel[0] == 0
                    assert channel[-1] == 0
                    samples = np.flatnonzero(np.abs(channel) >= 10 ** (-50 / 20))
                    max_onset = 70 if cue == "yard-wash" else 25
                    assert len(samples) and 0 <= samples[0] <= rate * max_onset / 1000, cue
                    onsets.append(1000 * samples[0] / rate)
                momentary, peak = _momentary(channels, rate), true_peak(channels)
                assert peak < -6, (cue, peak)
                readings.append((momentary, peak, onsets[0]))
                first_channels.append(channels[0])
                if cues[cue]["bus"] == "sfx":
                    assert take["captions"]["zh-CN"]["text"]
                    assert take["captions"]["en"]["text"]
                    foreground.append(momentary)
            for a, b in ((0, 1), (1, 2), (2, 0)):
                assert not np.array_equal(first_channels[a], first_channels[b])
            moments = [row[0] for row in readings]
            assert max(moments) - min(moments) < 3, cue
            levels[cue] = [tuple(round(value, 2) for value in row) for row in readings]
        assert max(foreground) - min(foreground) < 4
        print("dry [LUFS-M, dBTP, ms to -50 dBFS] by take:", levels)
        spatial = driver(page, "takes", [dict(id="wheel-pass", take=1, scene=scene) for scene in (
            dict(distance=1), dict(distance=8), dict(distance=8, occlusion=1),
            dict(pan=-1, endPan=1, speed=.8, direction="right", mono=True, reduced=True),
        )])
        print("wheel-pass dry LUFS-M near/far/wall/reduced:",
              [round(_momentary(decode(take["channels"]), rate), 2) for take in spatial["takes"]])


def test_export_local_dry_audition_and_replay_timeline(audio_browser, tmp_path):
    result = write_audition(tmp_path, audio_browser)
    assert result["clips"] == 26
    print(result)
