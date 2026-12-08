"""Browser sessions and transport for audio rendered by JavaScript."""

import base64
from argparse import ArgumentParser
from contextlib import contextmanager, nullcontext
from pathlib import Path
from wave import open as wave_open

import numpy as np
from playwright.sync_api import sync_playwright

from ga_harness.core.browser import open_browser, serve
from ga_harness.core.paths import HARNESS_ROOT

SKILL = HARNESS_ROOT / "skills" / "ga-audio"
KIT = SKILL / "kit"
PAGE = Path(__file__).with_name("page.js")


@contextmanager
def chromium(browser=None):
    """Borrow a browser or launch the Chromium required by the audio probe."""
    if browser is not None:
        yield browser
        return
    with sync_playwright() as playwright, open_browser(playwright, "chromium") as opened:
        yield opened


@contextmanager
def render_page(root=None, entry=None, browser=None):
    """Open a blank or served page with the shared audio driver."""
    with (serve(root) if root else nullcontext()) as preview, chromium(browser) as opened, opened.new_page() as page:
        if preview:
            page.goto(preview.base + entry)
        page.add_script_tag(path=PAGE)
        yield page


def driver(page, method, *args):
    return page.evaluate("([name, ...args]) => __gaAudioCheck[name](...args)", [method, *args])


def click_time(events, action, after):
    return next((event["t"] for event in events if event["type"] == "click" and event["trusted"]
                 and event.get("action") == action and event["t"] >= after), None)


def arguments(description, flags=None, *, exclusive=(), **options):
    parser = ArgumentParser(description=description)
    group = parser.add_mutually_exclusive_group() if exclusive else parser
    for name, details in (flags or {}).items():
        (group if name in exclusive else parser).add_argument(f"--{name}", **details)
    for name, details in options.items():
        parser.add_argument(name, **details)
    return parser.parse_args()


def decode(channels):
    return np.array([np.frombuffer(b"".join(map(base64.b64decode, channel if isinstance(channel, list) else [channel])),
                                   dtype="<f4") for channel in channels])


def write_wav(path, channels, rate, *, round_samples=False):
    samples = channels.T.astype(np.float64)
    scaled = np.floor(samples * 32767 + .5) if round_samples else samples * 32768
    pcm = scaled.clip(-32768, 32767).astype("<i2")
    with wave_open(str(path), "wb") as stream:
        stream.setparams((len(channels), 2, rate, 0, "NONE", "not compressed"))
        stream.writeframes(pcm.tobytes())
