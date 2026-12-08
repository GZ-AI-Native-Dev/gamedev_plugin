import socket
from urllib.parse import urlsplit

import pytest
from playwright.sync_api import sync_playwright

from ga_harness.core.browser import browser_launch_failure, open_browser, serve
from ga_harness.core.errors import BrowserLaunchError
from ga_harness.core.paths import REPO_ROOT

BRIDGE = REPO_ROOT / "games/bridge"


def test_browser_launch_and_real_page(monkeypatch):
    monkeypatch.setenv("GA_BROWSER_ENGINE", "chromium")
    monkeypatch.setenv("GA_CHROMIUM_CHANNEL", "chromium")
    with serve(BRIDGE) as server, sync_playwright() as playwright:
        with open_browser(playwright) as browser:
            page = browser.new_page()
            response = page.goto(server.base + "/game/index.html?seed=1&fast=1")
            assert response is not None and response.status == 200
            page.wait_for_function("window.__GA__?.version === 1", timeout=10_000)
        with pytest.raises(BrowserLaunchError) as unsupported:
            open_browser(playwright, "unavailable")
        assert unsupported.value.reason == "unknown_engine"
    address = urlsplit(server.base)
    with pytest.raises(ConnectionRefusedError):
        socket.create_connection((address.hostname, address.port), timeout=5)


def test_browser_launch_diagnostics():
    failure = browser_launch_failure(RuntimeError("Executable doesn't exist\nother lines"), "chromium", "msedge")
    assert failure == {
        "status": "unsupported", "engine": "chromium", "channel": "msedge", "reason": "not_installed",
        "gateStatus": "NOT_RUN",
        "message": "Browser failed to start (chromium/msedge). Install Microsoft Edge (`npx playwright install msedge`) and rerun. Executable doesn't exist",
    }
    timeout = browser_launch_failure(TimeoutError("Time expired"), "firefox")
    assert timeout["reason"] == "startup_timeout"
    assert timeout["message"] == "Browser startup timed out (firefox). Retry after checking machine load. Time expired"
