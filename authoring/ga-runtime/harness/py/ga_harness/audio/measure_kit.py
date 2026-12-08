"""Render the kit's recipes, beds, and representative mix in Chromium."""

from pathlib import Path

from ._browser import KIT, arguments, decode, driver, render_page
from .loudness import measure


if __name__ == "__main__":
    args = arguments(__doc__, kit=dict(nargs="?", type=Path, default=KIT / "ga-audio.js"))
    print("recipe      bus      samplePk  truePk  momentaryMax   (dBFS / dBTP / LUFS, default bus volumes, one event)")
    with render_page() as page:
        page.add_script_tag(path=args.kit)
        recipes = [(name, "recipe") for name in driver(page, "recipes")]
        for name, kind in recipes + [(name, name) for name in ("ambience", "music", "session")]:
            m = measure(decode(driver(page, "kit", name, kind)))
            if kind == "session":
                print(f"\n60 s session mix: integrated {m['lufs']:.1f} LUFS, short-term max {m['shortTerm']:.1f} LUFS, "
                      f"momentary max {m['momentary']:.1f} LUFS, true peak {m['dBTP']:.1f} dBTP, sample peak {m['peakDBFS']:.1f} dBFS")
            elif kind in ("ambience", "music"):
                print(f"{name:9} alone (20 s): integrated {m['lufs']:6.1f} LUFS, true peak {m['dBTP']:6.1f} dBTP")
            else:
                bus = ("ui" if name in ("tick", "hover", "confirm", "cancel", "deny")
                       else "stinger" if name in ("success", "failure") else "sfx")
                print(f"{name:11} {bus:8} {m['peakDBFS']:6.1f}  {m['dBTP']:6.1f}  {m['momentary']:6.1f}")
