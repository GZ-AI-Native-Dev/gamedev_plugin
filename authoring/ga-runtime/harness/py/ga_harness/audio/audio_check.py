"""Run A1–A9 against a playable package without fast mode."""

import json
import math
from contextlib import suppress
import re
import time
from pathlib import Path
from urllib.parse import quote

from playwright.sync_api import Error, TimeoutError as PlaywrightTimeout

from ga_harness.core.browser import serve

from ._browser import KIT, PAGE, SKILL, arguments, chromium, click_time, decode, driver, render_page
from .loudness import RATE, measure
from .music_check import check_music, integer, nearest

UNLOCK_MS = 500
SOUND_MS = 250
LEVEL_MS = 400
AUDIBLE_DB = -50
SILENT_DB = -60
LUFS_WINDOW = [-20, -14]
PEAK_CEILING = -1
CEREMONY_LEAD_MS = 45
CEREMONY_LAG_MS = 125
_MISSING = object()


def _verdict(status, **details):
    return dict(status=status, **details)


def _peak(levels, start, stop):
    return max((db for t, db in levels if start <= t <= stop), default=None)


def _clicked_probe(page, click_action, action):
    before = click_action(action)
    if before is None:
        return {}, None
    probe = driver(page, "probe")
    return probe, click_time(reversed(probe["inputs"]), action, before)


def _click_first(page):
    # Evaluate/locator calls grant activation. CDP locates the first target without page script.
    cdp = page.context.new_cdp_session(page)
    try:
        root = cdp.send("DOM.getDocument", {"depth": -1})["root"]
        nodes = cdp.send("DOM.querySelectorAll", {"nodeId": root["nodeId"], "selector": "[data-ga-action]"})
        for node_id in nodes["nodeIds"]:
            try:
                box = cdp.send("DOM.getBoxModel", {"nodeId": node_id})["model"]
            except Error:
                continue
            x0, y0, _, _, x1, y1, *_ = box["border"]
            x, y = (x0 + x1) / 2, (y0 + y1) / 2
            if min(box["width"], box["height"]) > 4 and min(x, y) > 0:
                page.mouse.click(x, y)
                page.wait_for_timeout(UNLOCK_MS + 100)
                return
    finally:
        cdp.detach()


def _startup(probe, checks):
    first = next((e["t"] for e in probe["inputs"] if e["trusted"] and e["type"] in ("pointerdown", "keydown")), None)
    activation = probe.get("activationAt")
    contaminated = first is not None and activation is not None and activation < first - 1
    timings = (("firstInputMs", first), ("activationAtMs", activation))
    harness = dict(contaminated=contaminated, **{key: nearest(value) for key, value in timings if value is not None})
    if first is None or contaminated:
        reason = ("page had user activation before the first trusted input" if contaminated
                  else "no trusted input reached the page")
        checks.update({key: _verdict("NOT_RUN", reason=reason) for key in ("A2.noAutoplay", "A1.unlock")})
        return first, harness
    contexts = probe["contexts"]
    running = [(c["id"], t - first) for c in contexts for t, state, *_ in c["states"] if state == "running"]
    early = [context_id for context_id, delay in running if delay < 0]
    audible = sum(t < first and db > SILENT_DB for t, db in probe["levels"])
    media = sum(m["t"] < first and not m["muted"] and m["volume"] > 0 for m in probe["media"])
    checks["A2.noAutoplay"] = _verdict("FAIL" if early or audible or media else "PASS",
        runningBeforeGesture=early, audibleBeforeGesture=audible, mediaBeforeGesture=media,
        contextsCreatedBeforeGesture=sum(c["created"] < first for c in contexts))
    states = [[f"{state}@{nearest(t - first)}ms" for t, state, *_ in c["states"]] for c in contexts]
    unlock = "PASS" if any(-1 <= delay <= UNLOCK_MS for _, delay in running) else "FAIL"
    checks["A1.unlock"] = _verdict(unlock, contexts=len(contexts), states=states)
    return first, harness


def _coverage(page, click_action, steps, checks):
    def kind(action):
        return re.sub(r"[-_:]?[0-9]+$", "", action)

    per_kind, latency, witness = {}, [], None
    for i in range(steps):
        state = driver(page, "state", True)
        if state["status"] != "playing" or not state["acts"]:
            break
        choices = [action for action in state["acts"] if kind(action) not in per_kind] or state["acts"]
        pick = choices[i % len(choices)]
        probe, t = _clicked_probe(page, click_action, pick)
        if t is None:
            continue
        start = next((e for e in probe["starts"] + probe["media"] if t - 2 <= e["t"] <= t + SOUND_MS), None)
        peak = _peak(probe["levels"], t, t + LEVEL_MS)
        row = per_kind.setdefault(kind(pick), dict(clicks=0, withSound=0, maxPeakDb=-200))
        row["clicks"] += 1
        row["maxPeakDb"] = max(row["maxPeakDb"], nearest(peak) if peak is not None else -200)
        if start and peak is not None and peak > AUDIBLE_DB:
            row["withSound"] += 1
            if state.get("snapshot") is not None:
                witness = dict(id=pick, snapshot=state["snapshot"])
            call = start["t"] - t
            offset = max(0, start["when"] - start["now"]) if start.get("when") else 0
            latency.append((call, call + 1000 * (offset + (start.get("latency") or 0))))
    silent = [name for name, row in per_kind.items() if not row["withSound"]]
    status = "NOT_RUN" if not per_kind else "FAIL" if silent else "PASS"
    checks["A3.coverage"] = _verdict(status, perKind=per_kind, silentKinds=silent)
    p95 = [sorted(samples)[math.floor(.95 * len(latency))] for samples in zip(*latency)]
    status = ("PASS" if p95[0] <= 50 and p95[1] <= 100 else "FAIL") if p95 else "NOT_RUN"
    call, audible = [round(value, 1) for value in p95] or [None, None]
    checks["A4.latency"] = _verdict(status, callP95Ms=call, audibleP95Ms=audible, samples=len(latency),
        note="audible = click->start() + scheduled offset + baseLatency + outputLatency (headless reports the latter two)")
    return witness


def _mute(page, click_action, witness):
    selector = '[data-ga-audio="mute"]'
    control = page.locator(selector).first
    if not control.count():
        label = "mute|sound|audio|静音|声音|音效"
        button = page.get_by_role("button", name=re.compile(label + "|volume|音量", re.I))
        switch, checkbox = (page.get_by_role(role, name=re.compile(label, re.I)) for role in ("switch", "checkbox"))
        control = button.or_(switch).or_(checkbox).first
    if not control.count():
        return _verdict("FAIL", reason=f"no {selector} element and no button/switch/checkbox named mute/sound/audio/音量")
    if not witness:
        return _verdict("NOT_RUN", reason="no audible action with a restorable starting snapshot")

    control_info = control.evaluate("__gaAudioCheck.muteControl")
    detail = dict(control=control_info, sampledAction=witness["id"])
    samples, missing = {}, []
    for mode in ("muted", "unmuted"):
        control.click()
        page.wait_for_timeout(100)
        restored = False
        with suppress(Error):
            restored = driver(page, "restore", witness)
        peak, suspended = None, False
        if restored:
            page.wait_for_timeout(100)
            probe, t = _clicked_probe(page, click_action, witness["id"])
            if t is not None:
                states = [ctx["states"][-1][1] for ctx in probe["contexts"]]
                suspended = bool(states) and "running" not in states
                peak = _peak(probe["levels"], t, t + LEVEL_MS + 50)
        detail[f"{mode}PeakDb"] = nearest(peak) if peak is not None else None
        if peak is None and not suspended:
            missing.append(mode)
        samples[mode] = peak, suspended
    if missing:
        return _verdict("NOT_RUN", **detail, reason="missing matched cue or output sample", missing=missing)
    muted, suspended = samples["muted"]
    unmuted, _ = samples["unmuted"]
    quiet = suspended if muted is None else muted <= SILENT_DB
    audible = unmuted is not None and unmuted > AUDIBLE_DB
    return _verdict("PASS" if quiet and audible and control_info["tab"] >= 0 else "FAIL", **detail)


def _loudness(page, click_action, seconds):
    rate = driver(page, "rate")
    if rate != RATE:
        return _verdict("NOT_RUN", reason=f"context sample rate {rate}; the BS.1770 K-weighting coefficients used are 48 kHz only")
    driver(page, "capture", True)
    end, n = time.monotonic() + seconds, 0
    while time.monotonic() < end:
        state = driver(page, "state")
        if state["status"] != "playing" or not state["acts"]:
            driver(page, "reset", 100 + n)
            page.wait_for_timeout(500)
        else:
            click_action(state["acts"][(n * 7) % len(state["acts"])])
            page.wait_for_timeout(1000)
        n += 1
    captures = driver(page, "capture", False)
    rates = [capture["sampleRate"] for capture in captures]
    if rates != [RATE]:
        return _verdict("NOT_RUN", reason="loudness needs one recorded 48 kHz Web Audio mix", capturedSampleRates=rates)
    channels = decode(captures[0]["channels"])
    duration = channels.shape[1] / RATE
    if duration < .4:
        return _verdict("NOT_RUN", reason="capture shorter than a 400 ms loudness block", seconds=duration)
    readings = measure(channels)
    lufs, sample, true = readings["lufs"], readings["peakDBFS"], readings["dBTP"]
    failures = [name for name, condition in (
        ("silence", sample <= SILENT_DB), ("clipping", sample >= 0 or true >= 0),
        ("integrated-out-of-range", not LUFS_WINDOW[0] <= lufs <= LUFS_WINDOW[1]),
        ("true-peak-ceiling", true > PEAK_CEILING),
    ) if condition]
    fields = dict(lufs="integratedLUFS", momentary="momentaryMaxLUFS", shortTerm="shortTermMaxLUFS",
                  peakDBFS="samplePeakDBFS", dBTP="truePeakDBTP")
    numbers = {fields[k]: round(v, 1) if math.isfinite(v) else "-Infinity" for k, v in readings.items()}
    return _verdict("FAIL" if failures else "PASS", seconds=round(duration, 1), failures=failures,
                    **numbers, window=LUFS_WINDOW, ceiling=PEAK_CEILING)


def _ceremonies(page, click_action, scenes):
    routes = []
    for scene in scenes:
        events = []
        routes.append(dict(seed=scene["seed"], events=events))
        driver(page, "reset", scene["seed"])
        for step in scene["steps"]:
            action, cue_id, delay = step["action"], step.get("ceremony"), step.get("impactMs", 0)
            failures = []
            record = dict(action=action, failures=failures, **({"ceremony": cue_id} if cue_id else {}))
            events.append(record)
            allowed = action in driver(page, "state")["acts"]
            t0 = click_action(action, delay + CEREMONY_LAG_MS + LEVEL_MS + 50) if allowed else None
            evidence = driver(page, "evidence", "inputs", "stingers", "levels") if t0 is not None else {}
            clicked_at = click_time(evidence["inputs"], action, t0) if evidence else None
            if clicked_at is None:
                failures.append("action-not-reached")
                break
            if "phase" in step and "phase" in evidence:
                record["phase"] = evidence["phase"]
            failures.extend(f"unexpected-{key}" for key in ("phase", "status")
                            if key in step and evidence.get(key, _MISSING) != step[key])
            if not cue_id:
                continue
            impact = clicked_at + delay
            earliest, latest = impact - CEREMONY_LEAD_MS, impact + CEREMONY_LAG_MS
            cues = [cue for cue in evidence["stingers"] if cue["id"] == cue_id and cue["t"] >= clicked_at - 2]
            if not cues:
                failures.append("missing-stinger")
                continue
            cue = cues[0]
            record.update(startOffsetMs=round(cue["scheduledAt"] - impact, 1), cuePeakDBFS=round(cue["peakDb"], 1))
            peak = _peak(evidence["levels"], earliest, latest + LEVEL_MS)
            failures.extend(name for name, failed in (
                ("duplicate-stinger", len(cues) > 1),
                ("stinger-out-of-sync", not earliest <= cue["scheduledAt"] <= latest),
                ("silent-stinger", cue["peakDb"] <= AUDIBLE_DB or cue["audibleAt"] is None
                 or cue["audibleAt"] > latest + LEVEL_MS),
                ("silent-output", peak is None or peak <= AUDIBLE_DB),
            ) if failed)
    failed = any(event["failures"] for route in routes for event in route["events"])
    return _verdict("FAIL" if failed else "PASS", routes=routes)


def _check_page(page, url, game, steps, seconds, scenes, sheet, levels):
    errors = []
    page.on("pageerror", lambda error: errors.append(error.message))
    entry = f"{url}?seed=1"
    response = page.goto(entry)
    if response is None or not response.ok:
        status = response.status if response is not None else "no response"
        raise ValueError(f"Cannot open audio-check entry {entry}: {status}")
    page.wait_for_timeout(1500)
    _click_first(page)
    checks = {}
    first, harness = _startup(driver(page, "probe"), checks)

    def click_action(action, wait_ms=LEVEL_MS + 50, timeout=5000):
        loc = page.locator(f'[data-ga-action={json.dumps(action, ensure_ascii=False)}]').first
        before = driver(page, "now")
        with suppress(PlaywrightTimeout):
            loc.click(timeout=timeout)
            if wait_ms:
                page.wait_for_timeout(wait_ms)
            return before
        return None

    has_api = driver(page, "hasApi")
    no_api = _verdict("NOT_RUN", reason="window.__GA__ missing")
    if not has_api:
        checks["A3.coverage"] = no_api
    witness = _coverage(page, click_action, steps, checks) if has_api else None
    checks["A5.mute"] = _mute(page, click_action, witness)
    hidden, shown = (driver(page, "visibility", hide) for hide in (True, False))
    visibility_ok = hidden and "running" not in hidden and "running" in shown
    checks["A6.hiddenTab"] = _verdict("PASS" if visibility_ok else "WARN", hiddenStates=hidden, shownStates=shown)
    if seconds:
        checks["A7.loudness"] = _loudness(page, click_action, seconds) if has_api else no_api
    checks["A8.ceremonies"] = (
        _ceremonies(page, click_action, scenes) if scenes and has_api and first is not None
        else _verdict("NOT_RUN", reason="requires --ceremonies, window.__GA__ and a trusted input"))
    checks["A9.music"] = _verdict("NOT_RUN", reason="requires --music")
    if sheet is not _MISSING:
        with render_page(KIT, "/ga-score.mjs", page.context) as score:
            checks["A9.music"] = check_music(page, score, url, click_action, sheet, levels, checks["A8.ceremonies"], AUDIBLE_DB)
    return dict(game=game, url=entry, checks=checks, notes=[], harness=harness, pageErrors=errors)


def _nonnegative(value):
    return type(value) in (int, float) and math.isfinite(value) and value >= 0


def _ceremony_scenes(plan):
    if plan is None:
        return None
    scenes = plan.get("scenes", []) if isinstance(plan, dict) else []
    for scene in scenes if isinstance(scenes, list) else []:
        steps = scene.get("steps") if isinstance(scene, dict) else None
        if not isinstance(steps, list) or not integer(scene.get("seed")):
            break
        if not all(isinstance(step, dict) and all(isinstance(value, str) and value for value in
                   (step.get("action"), step.get("ceremony", "-"))) and _nonnegative(step.get("impactMs", 0))
                   for step in steps) or not any("ceremony" in step for step in steps):
            break
    else:
        if isinstance(scenes, list) and scenes:
            return scenes
    raise ValueError("--ceremonies needs scenes with integer seeds, ordered action ids and at least one ceremony id per scene")


def check_audio(directory, *, steps=30, loudness_seconds=0, ceremony_plan=None, music_plan=_MISSING, browser=None):
    """Drive a packaged game in Chromium and return a verdict per audio check."""
    if not integer(steps) or steps < 0 or not _nonnegative(loudness_seconds):
        raise ValueError("--steps needs a nonnegative integer and --loudness needs a nonnegative duration")
    directory = Path(directory)
    manifest = json.loads((directory / "ga.json").read_bytes())
    scenes = _ceremony_scenes(ceremony_plan)
    levels = None
    with suppress(OSError, ValueError):
        if music_plan is not _MISSING:
            levels = json.loads((directory / "design/levels.json").read_bytes())
    viewport = manifest.get("viewport") or dict(width=1280, height=720)
    with serve(directory) as preview, chromium(browser) as opened, opened.new_context(viewport=viewport) as context:
        for script in (SKILL / "probe/audio-probe.js", PAGE):
            context.add_init_script(path=script)
        entry = quote(manifest["entry"])
        return _check_page(context.new_page(), f"{preview.base}/{entry}", manifest["id"],
                           int(steps), loudness_seconds, scenes, music_plan, levels)


if __name__ == "__main__":
    args = arguments(__doc__, dict(steps=dict(type=int, default=30), loudness=dict(type=float, default=0),
                                   ceremonies=dict(type=Path), music=dict(type=Path), json=dict(type=Path)),
                     directory=dict(nargs="?", default="."))
    ceremony = json.loads(args.ceremonies.read_bytes()) if args.ceremonies else None
    music = json.loads(args.music.read_bytes()) if args.music else _MISSING
    report = check_audio(args.directory, steps=args.steps, loudness_seconds=args.loudness, ceremony_plan=ceremony, music_plan=music)
    output = json.dumps(report, ensure_ascii=False, indent=2)
    print(output)
    if args.json:
        args.json.write_text(output, encoding="utf-8")
