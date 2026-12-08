"""Validate cue sheets and measure route transitions on the real score clock."""

import math

from playwright.sync_api import TimeoutError as PlaywrightTimeout

from ._browser import click_time, driver
from .loudness import RATE

STATES = ("title", "menu", "explore", "tension", "crisis", "win", "loss")
OUTCOMES = {"win": "won", "loss": "lost"}
_MISSING = object()


def integer(value):
    return type(value) is int or (type(value) is float and value.is_integer())


def _row(value):
    return value if isinstance(value, dict) else {}


def _nonempty(value):
    return isinstance(value, str) and bool(value.strip())


def validate_music(page, sheet, levels):
    """Validate the cue sheet against public beats and the browser score grid."""
    sheet, problems, beats = _row(sheet), [], _row(levels).get("beats")
    phases = [_row(beat).get("id") for beat in beats] if isinstance(beats, list) else []
    if not phases or any(not _nonempty(phase) for phase in phases) or len(set(phases)) != len(phases):
        problems.append("design/levels.json needs unique beat IDs")
    if problem := driver(page, "grid", sheet.get("grid"), RATE).get("problem"):
        problems.append(problem)
    for section, keys in (("states", STATES), ("phases", phases), ("ceremonies", phases)):
        rows = sheet.get(section)
        if not isinstance(rows, dict):
            problems.append(f"Missing {section} table")
            continue
        for key in keys:
            value = rows.get(key) if isinstance(key, str) else None
            if section == "ceremonies":
                if not isinstance(value, list) or not all(map(_nonempty, value)) or len(set(value)) != len(value):
                    problems.append(f"Missing or invalid ceremonies for {key}")
            elif not _nonempty(value):
                problems.append(f"Missing cue for {section}.{key}")
        problems.extend(f'Unknown {section} ID "{key}"' for key in rows if key not in keys)
    routes = sheet.get("routes") if isinstance(sheet.get("routes"), list) else []
    if not routes:
        problems.append("Music needs at least one seeded route")
    states_seen, phases_seen = set(), set()
    for i, route in enumerate(map(_row, routes), 1):
        steps = route.get("steps")
        if not integer(route.get("seed")) or not isinstance(steps, list) or not steps:
            problems.append(f"Music route {i} needs an integer seed and steps")
            continue
        for step in map(_row, steps):
            state, phase = step.get("state", _MISSING), step.get("phase", _MISSING)
            valid = (state is not _MISSING or phase is not _MISSING) and _nonempty(step.get("action"))
            if (not valid or state is not _MISSING and state not in STATES
                    or phase is not _MISSING and (not isinstance(phase, str) or phase not in phases)):
                problems.append(f"Music route {i} has an invalid action, state or phase")
                continue
            states_seen.add(state)
            phases_seen.add(phase)
            if (state is not _MISSING and phase is not _MISSING
                    and _row(sheet.get("states")).get(state) != _row(sheet.get("phases")).get(phase)):
                problems.append(f"Music route {i} expects different cues for {state} and {phase} on one step")
    for name, keys, seen in (("state", STATES, states_seen), ("phase", phases, phases_seen)):
        problems.extend(f'No music route visits {name} "{key}"' for key in keys if not isinstance(key, str) or key not in seen)
    return problems


def _start(cue):
    starts = cue["sources"][0]["starts"] if cue["sources"] else []
    return next(iter(starts), {})


def nearest(value):
    return math.floor(value + .5)


def _transitions(score, cues, contexts, grid, audible_db):
    origin = _start(cues[0]).get("when", math.nan) if cues else math.nan
    context = next((row for row in contexts if cues and row["id"] == cues[0]["ctx"]), None)
    if origin is None or not math.isfinite(origin) or context is None:
        return [], ["missing-score-clock"]
    rate = context["sampleRate"]
    timing = driver(score, "grid", grid, rate)["grid"]
    bar, fade, tolerance = timing["bar"], timing["fade"], 2 / rate

    def near(a, b):
        return abs(a - b) <= tolerance

    def aligned(start, index):
        bars = nearest(start.get("duration", 0) / bar)
        return (start.get("loop") and bars > 0 and index is not None
                and near(start["duration"], bars * bar) and near(start["offset"], index % bars * bar))

    edges, failures, previous_bar = [], [], -1
    for i, cue in enumerate(cues):
        at = _start(cue).get("when", math.nan)
        index = nearest((at - origin) / bar) if math.isfinite(at) else None
        starts = [source["starts"] for source in cue["sources"]]
        issues = [name for name, failed in (
            ("different-audio-clock", cue["ctx"] != context["id"]),
            ("unsynchronized-stems", any(len(row) != 1 or not near(row[0]["when"], at) for row in starts)),
            ("misaligned-loop", any(not aligned(next(iter(row), {}), index) for row in starts)),
            ("silent-cue", cue["peakDb"] <= audible_db),
        ) if failed]
        if i:
            outgoing = cues[i - 1]
            if index is None or previous_bar is None or index <= previous_bar or not near(at, origin + index * bar):
                issues.append("off-bar")

            def faded(layer, start, end):
                events = layer["gain"]
                return (any(e["key"] == "setValueAtTime" and e["value"] == start and near(e["at"], at) for e in events)
                        and any(e["key"] == "linearRampToValueAtTime" and e["value"] == end
                                and near(e["at"], at + fade) for e in events))

            cut_short = any(s["stops"] and s["stops"][-1] < at + fade - tolerance for s in outgoing["sources"])
            if cut_short or not (faded(cue, 0, 1) and faded(outgoing, 1, 0)):
                issues.append("missing-crossfade")
            edges.append({"from": outgoing["id"], "to": cue["id"], "bar": index,
                          "at": at if math.isfinite(at) else None, "fadeSeconds": fade, "failures": issues})
        else:
            failures.extend(issues)
        previous_bar = index
    return edges, failures


def check_music(page, score, url, click_action, sheet, levels, ceremonies, audible_db):
    """Read observed cues, compare staged events and check their bar-aligned fades."""
    if problems := validate_music(score, sheet, levels):
        return dict(status="FAIL", problems=problems)
    passed = {(event.get("phase"), event.get("ceremony")) for route in ceremonies.get("routes", [])
              for event in route["events"] if not event["failures"]}
    unverified = [dict(phase=phase, id=cue) for phase, cues in sheet["ceremonies"].items() for cue in cues
                  if (phase, cue) not in passed]
    grid, routes = sheet["grid"], []
    timeout = 1500 + (2 * grid["beatsPerBar"] + grid["fadeBeats"]) * 60000 / grid["bpm"]
    for route in sheet["routes"]:
        seed, visits = route["seed"], []
        page.goto(f"{url}?seed={str(seed).replace('+', '%2B')}")
        try:
            page.wait_for_function("__gaAudioCheck.musicReady", timeout=timeout).dispose()
        except PlaywrightTimeout:
            routes.append(dict(seed=seed, visits=visits, transitions=[], failures=["game-api-not-ready"]))
            continue
        for step in route["steps"]:
            state, phase = step.get("state"), step.get("phase")
            cue = sheet["states"][state] if state is not None else sheet["phases"][phase]
            issues = []
            record = {key: step[key] for key in ("action", "state", "phase") if key in step}
            record.update(cue=cue, failures=issues)
            visits.append(record)
            t0 = click_action(step["action"], 0, timeout)
            if t0 is None:
                issues.append("action-target-unavailable")
                break
            try:
                page.wait_for_function("__gaAudioCheck.musicSettled", arg=cue, timeout=timeout).dispose()
            except PlaywrightTimeout:
                issues.append("cue-did-not-settle")
            evidence = driver(page, "evidence", "inputs", "levels", "musicCues")
            clicked = click_time(evidence["inputs"], step["action"], t0) is not None
            observed = (evidence["musicCues"] or [{}])[-1]
            peak = max((db for t, db in evidence["levels"] if t >= t0), default=-200)
            issues.extend(name for name, failed in (
                ("action-not-reached", not clicked),
                ("unexpected-phase", phase is not None and evidence.get("phase") != phase),
                ("unexpected-outcome", state in OUTCOMES and evidence.get("status") != OUTCOMES[state]),
                ("wrong-cue", observed.get("id") != cue),
                ("silent-output", peak <= audible_db),
            ) if failed)
            if "peakDb" in observed:
                record["cuePeakDBFS"] = observed["peakDb"]
            if not clicked:
                break
        timing = driver(page, "evidence", "musicCues", "contexts")
        transitions, failures = _transitions(score, timing["musicCues"], timing["contexts"], grid, audible_db)
        routes.append(dict(seed=seed, visits=visits, transitions=transitions, failures=failures))
    failures = [] if any(route["transitions"] for route in routes) else ["no-observed-crossfade"]
    failed = failures or unverified or any(row["failures"] for route in routes
                                           for row in (route, *route["visits"], *route["transitions"]))
    return dict(status="FAIL" if failed else "PASS", routes=routes, unverifiedCeremonies=unverified, failures=failures)
