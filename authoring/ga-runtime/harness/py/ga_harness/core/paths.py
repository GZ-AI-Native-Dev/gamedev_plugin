"""Paths to the source checkout and harness."""

from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[4]
HARNESS_ROOT = REPO_ROOT / "harness"
