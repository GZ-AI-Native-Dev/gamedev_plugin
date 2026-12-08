"""Export a local dry physical-effects WAV and its caption timeline."""

import json
from pathlib import Path

import numpy as np

from ._browser import SKILL, arguments, decode, driver, render_page, write_wav

SCENES = [
    dict(pan=-1, endPan=1, direction="right", speed=.8),
    dict(pan=1, endPan=-1, direction="left", speed=.8),
    dict(distance=8), dict(distance=8, occlusion=1), dict(reduced=True, mono=True),
]


def write_audition(out, browser=None):
    """Export the shipped recipe takes and spatial variants to the output directory."""
    with render_page(SKILL / "extensions/physical-sfx", "/recipes.mjs", browser) as page:
        spatial = [dict(id="wheel-pass", take=1, scene=scene) for scene in SCENES]
        takes = driver(page, "takes", None, spatial)
    rate, rows = takes["sampleRate"], takes["takes"]
    hop, lead = round(rate * .72), round(rate * .25)
    pcm = np.zeros((2, lead + len(rows) * hop), dtype=np.float32)
    for i, row in enumerate(rows):
        channels = decode(row.pop("channels"))
        frame, length = lead + i * hop, channels.shape[1]
        pcm[:, frame:frame + length] = channels
        row.update(atMs=1000 * frame / rate, lengthMs=1000 * length / rate)
    (out := Path(out)).mkdir(parents=True, exist_ok=True)
    write_wav(out / "physical-sfx.wav", pcm, rate, round_samples=True)
    (out / "timeline.json").write_text(json.dumps(dict(sampleRate=rate, timeline=rows), indent=2, ensure_ascii=False) + "\n",
                                      encoding="utf-8")
    return dict(clips=len(rows), seconds=pcm.shape[1] / rate)


if __name__ == "__main__":
    args = arguments(__doc__, dict(out=dict(required=True, type=Path)))
    print(json.dumps(write_audition(args.out)))
