"""Headless game sessions using the existing Python environment client."""

import sys

from .paths import HARNESS_ROOT


def open_env(package, *, seat="player"):
    """Open a closeable ga_env.Env on the source checkout's JSON Lines runtime."""
    client_dir = str(HARNESS_ROOT / "agent-api/python")
    if client_dir not in sys.path:
        sys.path.insert(0, client_dir)
    from ga_env import Env

    return Env(package=package, seat=seat)
