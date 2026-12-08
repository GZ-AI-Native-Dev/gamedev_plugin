# Automated audio checks (proposed `audio` suite)

Install the [Python tools](../../../py/README.md#setup-and-tests), then run from the checkout root.

```
python -m ga_harness.audio.audio_check games/<id> [--steps 30] [--loudness 60] [--ceremonies route.json] [--music design/music-cues.json] [--json qa/audio.json]
```

- `probe/audio-probe.js` is a browser init script. It wraps the
  `AudioContext` constructors (records every context and each state change with timestamps and
  `navigator.userActivation.hasBeenActive`), `AudioScheduledSourceNode.prototype.start` (every
  oscillator / buffer source start, with `when`, `currentTime`, `baseLatency + outputLatency`),
  `HTMLMediaElement.prototype.play`, all `pointerdown / keydown / click / touchend` events with
  `isTrusted` and the `data-ga-action` id, and `AudioNode.prototype.connect` /`disconnect`: every
  connection to a realtime destination is mirrored into a per-context sum feeding per-channel
  analysers (sampled every 20 ms for peak dBFS) and a `ScriptProcessorNode` recorder (only
  stores while `recording`). A8 taps each identified stinger on its own gain and measures
  separate output levels at the destination.
- `ga_harness.audio.audio_check` serves the package, opens it **without `?fast=1`**, drives it with
  real mouse clicks and writes a verdict per check.
- `ga_harness.audio.loudness` is the BS.1770-5 meter (integrated, momentary, short-term, sample peak, true peak).

## Browser audio capture

1. **Default headless browser automation enforces the autoplay policy**: a context created on load is
   `suspended` until a trusted click. Adding `--autoplay-policy=…` switches made it start
   `running`. Use default flags.
2. **browser automation grants user activation on any page-script call.** `page.evaluate`,
   `waitForFunction`, `waitForSelector` and even `locator.boundingBox` flipped
   `navigator.userActivation.hasBeenActive` to true. So the check runs no page script before
   its first click; it finds the first `[data-ga-action]` through the CDP DOM domain
   (`DOM.querySelectorAll` + `DOM.getBoxModel`) and clicks with `page.mouse.click`. The probe
   records when activation first appears; if it precedes the first trusted input, A1/A2 are
   reported `NOT_RUN` ("harness contaminated"), never PASS.
3. **`ga`'s existing `openGame` uses `?fast=1` and `waitForFunction`**, so it cannot host this
   suite; it needs its own page. Games may skip sound in fast mode (bank-run does).
4. **Headless keeps a background tab `visible`**, so A6 overrides `document.hidden` /
   `visibilityState` and dispatches `visibilitychange`.
5. **An `AnalyserNode` that is not connected onward still updates** in the verification browser, so the tap
   adds no audible path. The recorder is connected through a zero gain to keep it pulled.
6. **Sample rate was 48 000 Hz** in a headless browser on macOS. The meter's K-weighting
   coefficients are for 48 kHz; at any other rate A7 reports `NOT_RUN`.

## The checks

| Id | What is measured | PASS when | Notes |
|---|---|---|---|
| A1 unlock | context list and state history after the first trusted `pointerdown` | some context reaches `running` within 500 ms of it | FAIL means the game never resumes / creates on gesture |
| A2 no autoplay | contexts `running`, analyser peaks > -60 dBFS, unmuted `play()` calls, all before the first trusted input | none | under the default policy a FAIL means the game tries audible media before a gesture |
| A3 coverage | for up to `--steps` actions, preferring action kinds not yet covered (id with trailing number stripped): source `start()` or media `play()` within 250 ms of the trusted `click`, and analyser peak > -50 dBFS within 400 ms | every clicked kind made a sound at least once | lists `silentKinds`; kinds never offered in the run are not judged |
| A4 latency | click → first `start()` call; plus `max(0, when - currentTime)` plus `baseLatency + outputLatency` | p95 call ≤ 50 ms and p95 audible estimate ≤ 100 ms | Nielsen's 0.1 s; BT.1359's -125 ms sound-late detectability bounds the visual sync |
| A5 mute | Click the mute control, then unmute it. For each branch, restore the same pre-action snapshot and make a trusted click on the same audible action. | muted peak ≤ -60 dBFS (or every measured context is stopped and no peak was sampled), unmuted peak > -50 dBFS, control focusable (`tabIndex ≥ 0`) | Mark the control with `data-ga-audio="mute"`. There is a fallback for an accessible button, switch or checkbox with a sound or mute label. Missing matched evidence is `NOT_RUN`. |
| A6 hidden tab (advisory) | simulated `visibilitychange` to hidden, then visible | contexts leave `running` when hidden and return | WARN, not FAIL |
| A7 loudness (opt-in, `--loudness N`) | `__GA__.reset(7)`, then N seconds of real clicks (one decision per ~1.5 s, resetting on game end), recorded at the destination | integrated -20 … -14 LUFS and true peak ≤ -1 dBTP | One recorded 48 kHz Web Audio mix. Reports sample peak, true peak, momentary/short-term maxima and distinct reasons for silence or clipping. |
| A8 ceremonies (opt-in, `--ceremonies route.json`) | Seeded resets and real clicks, expected phase/outcome when specified, matched stinger ID with measured PCM, destination sound | A measured cue starts within the impact window (45 ms early to 125 ms late) and the cue and output exceed -50 dBFS | An action tick or continuous score cannot supply the measured stinger. Headless start time estimates context plus reported output latency. |
| A9 music (opt-in, `--music design/music-cues.json`) | Cue coverage, actual stem starts and gain automation, cue PCM, and A8 evidence for the sheet's ceremony IDs | Every listed state and public phase produces its expected audible cue, and each observed cue change starts on the score grid with an overlapping fade | Checks timing and coverage on the supplied routes. Harmony and style need a listening pass. |

Statuses: `PASS`, `FAIL`, `WARN` (advisory), `NOT_RUN` (with a reason). Consistent with the
harness: not run is not passed.

## Music cue sheet and routes

Use the source fixture sheet `harness/cli/test/fixtures/audio-score/design/music-cues.json`
as a format reference and the [music direction brief](music-direction.md) for spotting.
The standalone probe reads the sheet passed to `--music` and compares it with the
package's `design/levels.json`. A9 reports its verdict in JSON.

| Field | Required content |
|---|---|
| `grid` | `bpm`, integer `beatsPerBar` and `fadeBeats` greater than zero and at most one bar |
| `states` | Runtime cue ID for each of `title`, `menu`, `explore`, `tension`, `crisis`, `win` and `loss` |
| `phases` | Default cue ID for every `design/levels.json` beat ID |
| `ceremonies` | Stable ceremony IDs grouped by public phase, with an empty array for a phase without ceremonies |
| `routes` | One or more `{ seed, steps }` objects. Each step has an exact `data-ga-action` ID and an expected `state`, `phase` or both when both map to the same cue. |

Each route opens a fresh page with `?seed=<seed>` and takes trusted clicks. Begin on
the actual sound-unlock action if the title needs a separate gesture. Cover every state
and phase across routes. Include both endings and representative returns to a quieter
state. Give A8 a matching route step with the `ceremony` ID and its expected `phase`
for every ceremony in the sheet. Author enough intervening play for each stinger's tail.

The score kit registers each cue's gain and looping buffer sources with
`__GA_AUDIO_PROBE__.observeMusicCue(id, gainNode, sources)` before scheduling. The
probe intercepts real Web Audio calls and taps individual cue audio. The first cue
establishes the bar origin. Each following cue must start on that grid and at the
corresponding loop offset, within two samples. Its gain must ramp from zero to one as the
previous cue ramps from one to zero over the same fade. Stem starts must be synchronous.
Both the individual cue and live mix must be audible. A custom mixer can use the same
registration and actual Web Audio scheduling contract.

## Ceremony routes and fixture

Create a route with enough actions to reach each key ceremony. Use multiple scenes when
win and loss require different actions. Each scene specifies a seed and an ordered list of
`steps` with an exact `action` from `legalActions()` and its real `data-ga-action` target.
On the ceremony step, include the ID used in `audio.music.ceremony`, the intended delay from
the click to the reveal as `impactMs` (defaults to 0), and any expected `phase` or `status`.
Include at least one expectation per scene and enumerate the game's important outcomes.
The probe starts a fresh state per scene. Schedule routes so the previous stinger can finish.

```json
{
  "scenes": [
    {
      "seed": 42,
      "steps": [
        { "action": "cast", "phase": "fight" },
        { "action": "land", "ceremony": "landed", "impactMs": 160, "status": "won" }
      ]
    }
  ]
}
```

The route is a test expectation supplied by QA. The kit exposes its cue node to the injected
probe only while scheduling a stinger. The probe checks measured audio from that node and
audible output in the expected window. Games that supply their own mixer can call
`window.__GA_AUDIO_PROBE__?.observeStinger(id, cueNode, when, end)` with the actual dedicated
node and audio-context times in seconds. The probe also needs the mixer output routed
through Web Audio. It validates the authored timing and signal in the verification browser. Use a capture of
the actual animation and listen on target devices to verify audiovisual sync and feel.

Run `python -m pytest harness/py/tests/audio -q` and `node --test harness/cli/test/audio*.test.mjs`.
The regression fixture uses the real kit and browser
and plays the same seeded route with normal audio, a muted PCM path, an overdriven output and
a missing stinger. Short captures speed up the fixture. Meter a 60 s representative session
when accepting a game. The CLI writes check verdicts as JSON. Automation should read the
verdicts.

## Static checks (doc lint, proposed for `ga verify`)

- **Event table complete**: every action kind that `legalActions()` returns over the seeded
  winning path (ids stripped of trailing numbers) and every `S.events[].kind` seen in that run
  appears as a row in `design/audio.md`'s event table. Measure: run the path in the existing
  `outcome` harness, collect kinds, parse the Markdown table's first column.
- **Visual equivalent present**: every row whose role is not `ui` has a non-empty "Visual" and
  "Caption" cell (caption may be `—` only when the visual is on screen at the same moment).
- **Provenance**: every audio file under `game/` appears in `game/assets/manifest.json` with
  `licence` (the existing `assets` suite can include audio extensions).
- **No uncompressed audio**: no `.wav` / `.aif` under `game/`.

## Integration sketch for `ga verify`

To integrate the standalone probe, supply a representative replay and a checked-in ceremony
route. Use A1–A5, A7 and A8 as required verdicts with A6 advisory, and keep the JSON in QA
evidence. The production entry point for this task is the standalone command above.
