"""Shared task sampling and rule-aware policy access for baseline training."""

import argparse
import json
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from pathlib import Path

API = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API / "python"))
from ga_env import Env

def compact(value):
    """Encode JSON for tool messages and checkpoints without extra whitespace."""
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))

def seeded_random(seed):
    """Return the arena's seeded random stream for reproducible task sampling."""
    mask = (1 << 32) - 1

    def draw():
        nonlocal seed
        seed = (seed + 0x6D2B79F5) & mask
        mixed = ((seed ^ (seed >> 15)) * (seed | 1)) & mask
        mixed = (mixed ^ (mixed + (mixed ^ (mixed >> 7)) * (mixed | 61))) & mask
        return (mixed ^ (mixed >> 14)) / (1 << 32)

    return draw

def rollout_parser(description, count):
    """Build the common train and demonstration-export flags."""
    parser = argparse.ArgumentParser(description=description, allow_abbrev=False)
    parser.add_argument("package", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--n", type=int, default=count)
    parser.add_argument("--offset", type=int, default=0)
    parser.add_argument("--difficulty", type=int)
    parser.add_argument("--scenario")
    return parser

def sample_train(declaration, args):
    """Return the requested slice of the arena's shuffle of the train split."""
    interval = declaration["splits"]["train"]
    size = interval["to"] - interval["from"] + 1
    if args.n < 1 or args.offset < 0 or args.offset + args.n > size:
        raise ValueError("Invalid task split or sample size")
    difficulty = declaration["defaultDifficulty"] if args.difficulty is None else args.difficulty
    if difficulty not in declaration["difficulties"]:
        raise ValueError("Unknown difficulty")
    options = {"split": "train", "difficulty": difficulty}
    if args.scenario is not None:
        options["scenario"] = args.scenario
    draw = seeded_random(349129)
    swapped = {}
    seeds = []
    for index in range(args.offset + args.n):
        slot = index + int(draw() * (size - index))
        pick = swapped.get(slot, slot)
        swapped[slot] = swapped.get(index, index)
        swapped.pop(index, None)
        if index >= args.offset:
            seeds.append(interval["from"] + pick)
    return seeds, options

def package_info(package):
    """Read the package manifest and open its shared headless environment."""
    return json.loads((package / "ga.json").read_text(encoding="utf-8")), Env(package, _analytics_handled=True)


@contextmanager
def informed_policy(package, manifest):
    """Open the package's declared policy with the same runner as arena."""
    path = (package / manifest["baselines"]["informed"]).resolve()
    command = ([os.environ.get("GA_PYTHON") or "python3", "-B", "-u", path]
               if path.suffix == ".py" else ["node", API / "js/policy-runner.mjs", path])
    with ThreadPoolExecutor(1) as reader, subprocess.Popen(
        command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8",
    ) as process:
        def request(op, **data):
            process.stdin.write(compact({"op": op, **data}) + "\n")
            process.stdin.flush()
            line = reader.submit(process.stdout.readline, 65537).result(timeout=5)
            if not line:
                raise RuntimeError("Informed policy exited without responding")
            if len(line.rstrip("\n").encode("utf-8")) > 65536:
                raise ValueError("Policy response exceeds 64 KiB")
            return json.loads(line)

        try:
            yield request
        finally:
            process.stdin.close()
            try:
                process.wait(timeout=1)
            except subprocess.TimeoutExpired:
                process.kill()
