"""Render and meter a pack's audition. Add --capture to save both WAVs."""

import json
import math
from pathlib import Path

from ._browser import SKILL, arguments, decode, driver, render_page, write_wav
from .loudness import RATE, integrated, measure, momentary_max, sample_peak


def inspect_mood(page, mood, *, capture=None, tune=False):
    """Return a pack report or suggested gains, with optional local WAV export."""
    def render(mode, cue=None, gain=None):
        return decode(driver(page, "pack", mode, mood, cue, gain))

    def match(mode, cue, target, metric):
        low, high = -45, 20
        for _ in range(9):
            gain = (low + high) / 2
            if metric(render(mode, cue, gain)) > target:
                high = gain
            else:
                low = gain
        return math.floor(low + high + .5) / 2

    metadata = driver(page, "pack", "metadata", mood)
    groups = (("effect", metadata["effects"], [-27, -22.5, -21, -18]),
              ("stinger", metadata["stingers"], [-15.5, -16, -16.5]))
    if tune:
        gains = {mode + "s": [match(mode, cue, target, momentary_max) for cue, target in zip(cues, targets)]
                 for mode, cues, targets in groups}
        return dict(gains, bed=match("bed", None, -21.5, integrated))

    def meter(pcm):
        return {key: value for key, value in measure(pcm).items() if key != "shortTerm"}

    session = render("session")
    report = {name: meter(render(name)) for name in ("bed", "reducedSelect", "reducedBlocked", "mute")}
    report.update(session=meter(session), sampleRate=RATE, sections=metadata["sections"],
                  seamDBFS=sample_peak(metadata["seam"]),
                  solo={cue: meter(render(mode, cue)) for mode, cues, _ in reversed(groups) for cue in cues})
    if capture is not None:
        capture = Path(capture)
        capture.mkdir(parents=True, exist_ok=True)
        write_wav(capture / f"{mood}-session.wav", session, RATE)
        write_wav(capture / f"{mood}-auditions.wav", render("auditions"), RATE)
    return report


if __name__ == "__main__":
    choices = json.loads((SKILL / "packs/sources.json").read_bytes())["moods"]
    args = arguments(__doc__, dict(capture=dict(type=Path), tune=dict(action="store_true")),
                     exclusive=("capture", "tune"), mood=dict(choices=choices))
    with render_page(SKILL, f"/packs/audition/{args.mood}.html") as page:
        report = inspect_mood(page, args.mood, capture=args.capture, tune=args.tune)
    print(json.dumps(report, indent=2).replace("-Infinity", "null"))
