"""Python Playwright sessions and access to the ga preview server."""

import os
import re
import subprocess
from contextlib import contextmanager
from pathlib import Path
from select import select
from types import SimpleNamespace

from .errors import BrowserLaunchError
from .paths import HARNESS_ROOT

_ENGINES = ("chromium", "firefox", "webkit")


def browser_launch_failure(error, engine, channel=None):
    text = str(error)
    first_line = text.split("\n", 1)[0]
    target = f"{engine}/{channel}" if channel else engine
    if type(error).__name__ == "TimeoutError":
        reason = "startup_timeout"
        message = f"Browser startup timed out ({target}). Retry after checking machine load. {first_line}"
    else:
        reason = "not_installed" if re.search(
            r"Executable doesn't exist|Cannot find package", text) else "launch_failed"
        install = f"Install with `npx playwright install {engine}`"
        if channel and channel not in _ENGINES:
            brand, binary = ("Microsoft Edge", "msedge") if channel.startswith("msedge") else ("Google Chrome", "chrome")
            install = f"Install {brand} (`npx playwright install {binary}`)"
        message = f"Browser failed to start ({target}). {install} and rerun. {first_line}"
    return dict(status="unsupported", engine=engine, **({"channel": channel} if channel else {}),
                reason=reason, gateStatus="NOT_RUN", message=message)


def open_browser(playwright, engine=None, *, channel=None):
    """Return a headless Playwright Browser or raise a structured launch error."""
    if engine is None:
        engine = os.environ.get("GA_BROWSER_ENGINE") or "chromium"
    if engine not in _ENGINES:
        raise BrowserLaunchError(dict(
            status="unsupported", engine=engine, reason="unknown_engine", gateStatus="NOT_RUN",
            message=f"Unknown browser engine {engine}. Set GA_BROWSER_ENGINE to chromium, firefox or webkit.",
        ))
    if engine == "chromium" and channel is None:
        channel = os.environ.get("GA_CHROMIUM_CHANNEL")
    try:
        return getattr(playwright, engine).launch(headless=True, **({"channel": channel} if channel else {}))
    except Exception as error:
        raise BrowserLaunchError(browser_launch_failure(error, engine, channel)) from error


@contextmanager
def serve(root):
    """Yield the loopback base URL from a ga serve process for the directory."""
    root = Path(root).resolve(strict=True)
    command = ["node", str(HARNESS_ROOT / "cli" / "ga.mjs"), "serve", str(root), "--raw"]
    with subprocess.Popen(command, stdout=subprocess.PIPE, text=True, encoding="utf-8") as process:
        try:
            readable, _, _ = select([process.stdout], [], [], 30)
            if not readable:
                raise TimeoutError(f"ga serve did not report a URL for {root} within 30 seconds")
            base = process.stdout.readline().strip()
            if not re.fullmatch(r"http://127\.0\.0\.1:[0-9]{1,5}", base):
                raise RuntimeError(f"ga serve did not report a loopback URL for {root}: {base!r}")
            yield SimpleNamespace(base=base)
        finally:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
