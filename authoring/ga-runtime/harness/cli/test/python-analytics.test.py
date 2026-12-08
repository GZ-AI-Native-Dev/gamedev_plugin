"""GameHub reporting tests for the .py client the single-seat adapter adapter."""

import base64
import io
import os
import tempfile
import threading
import unittest
from contextlib import redirect_stderr
from pathlib import Path
from unittest.mock import patch

import gymnasium

import ga_gymnasium


ORIGIN = "https://stats.example.org"
ROOT = Path(__file__).resolve().parents[3]


class AnalyticsTests(unittest.TestCase):
    def setUp(self):
        ga_gymnasium._analytics_noticed.clear()
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.state = Path(temporary.name)

    def test_detect_caller(self):
        caller = ga_gymnasium._detect_caller
        self.assertEqual(caller({"CLAUDECODE": "present"}, True, lambda: []), "agent")
        self.assertEqual(caller({}, True, lambda: ["zsh", "claude"]), "agent")
        self.assertEqual(caller({}, False, lambda: []), "agent")
        self.assertEqual(caller({}, True, lambda: ["zsh", "Terminal"]), "human")

    def test_notice_once_and_respect_opt_out(self):
        calls = []
        delivered = threading.Semaphore(0)

        def sender(origin, event):
            calls.append((origin.hostname, event))
            delivered.release()
            raise OSError("stats unavailable")

        stderr = io.StringIO()
        with redirect_stderr(stderr):
            for overrides in ({}, {"GA_HUB_STATS": ORIGIN + "/"},
                              {"GA_HUB_STATS": ORIGIN, "GA_NO_ANALYTICS": "1"},
                              {"GA_HUB_STATS": ORIGIN, "DO_NOT_TRACK": "1"}):
                ga_gymnasium._report_agent_run("pond", environ={**overrides, "XDG_STATE_HOME": str(self.state)}, sender=sender)
            self.assertFalse(delivered.acquire(timeout=0.05))
            self.assertFalse((self.state / "game-anything").exists())
            for _ in range(2):
                ga_gymnasium._analytics_noticed.clear()
                ga_gymnasium._report_agent_run(
                    "pond", environ={"GA_HUB_STATS": ORIGIN, "CODEX": "1", "XDG_STATE_HOME": str(self.state)}, sender=sender
                )
                self.assertTrue(delivered.acquire(timeout=2))
        self.assertEqual(calls, [("stats.example.org", {"game": "pond", "kind": "agent-run", "caller": "agent"})] * 2)
        self.assertEqual(len(stderr.getvalue().splitlines()), 1)
        self.assertIn("GA_NO_ANALYTICS=1 or DO_NOT_TRACK=1", stderr.getvalue())
        self.assertEqual((self.state / "game-anything/analytics-notice").read_bytes(), b"")

    def test_gymnasium_make_reports_once_for_the_local_cli_child(self):
        package = ROOT / "harness/cli/test/fixtures/env-market"
        identifier = ga_gymnasium.register_game(package)
        handler = ga_gymnasium._report_agent_run
        delivered = threading.Event()
        reported = []

        def sender(origin, event):
            reported.append((origin.hostname, event))
            delivered.set()

        # This replaces the child's sender and checks the .py client adapter is the sole reporter.
        preload = b"""if (process.env.GA_ENV_ANALYTICS_HANDLED !== '1') process.exit(97);
        globalThis.fetch = () => { throw new Error('Unexpected child analytics'); };"""
        command = ["node", "--import", "data:text/javascript;base64," + base64.b64encode(preload).decode(),
                   str(ROOT / "harness/cli/ga.mjs"), "env", str(package)]
        with patch.dict(os.environ, {"GA_HUB_STATS": ORIGIN, "GA_NO_ANALYTICS": "0", "DO_NOT_TRACK": "0",
                                     "CODEX": "1", "XDG_STATE_HOME": str(self.state)}):
            with patch.object(ga_gymnasium, "_report_agent_run", side_effect=lambda game: handler(game, sender=sender)):
                env = gymnasium.make(identifier, package=None, command=command)
                try:
                    self.assertTrue(delivered.wait(timeout=2))
                    _, info = env.reset(seed=7)
                    self.assertTrue(info["legal"])
                finally:
                    env.close()
        self.assertEqual(reported, [("stats.example.org", {"game": "env-market", "kind": "agent-run", "caller": "agent"})])


if __name__ == "__main__":
    unittest.main()
