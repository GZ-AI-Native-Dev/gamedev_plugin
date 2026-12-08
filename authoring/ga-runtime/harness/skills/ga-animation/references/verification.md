# Motion performance and verification

## Budget a crowded scene

Targets for a 60 Hz game start at 16.7 ms per displayed frame. Use these as provisional
authoring budgets for the vertical slice, then profile the actual target phone and desktop.

| Work | Starting budget |
| --- | --- |
| Presentation update including pose and particles | ≤ 2 ms p95 CPU, measured around those systems. |
| Whole frame | ≤ 16.7 ms target, plus headroom for input, browser layout and GPU work. Avoid repeated 33 ms frames. |
| Concurrent transient particles | 48 on low tier, 96 on standard, with one declared cap per stage. Lower rare burst density when several cues collide. |
| Backing pixel ratio | Begin with caps of 1.5 on low tier and 2 on standard. Check text, silhouettes and compositor cost on the actual viewport. |
| Atlas residency | Start with ≤ 16 MiB decoded color textures for the visible cast and effects in a mobile slice. RGBA8 consumes about 4 MiB for a 1024² page without mipmaps. Measure current residency as the cast grows. |
| Non-essential translucent passes | Start with ≤ 2 over a given area. Reduce the occupied area and inspect overdraw when the busy frame spikes. |

Run 30 seconds of the busiest authored scene after warmup, including repeated input and
one ceremony. Log p50, p95, p99, biggest gap and long events, viewport, DPR, device, browser,
build and replay. Inspect the browser performance profile for CPU, compositing and GPU
bottlenecks. Compare the same replay on a real phone in both reduced and normal modes. Check
the final pose, audio, focus and placement by playing. Use the same rule trace when disabling
optional layers to locate expensive effects.

## Required motion suite

`harness/cli/lib/anim.mjs` exports `anim({ pkg, browser, base })` with the suite's usual
`{ status, summary, details }` result. Full `ga verify` requires `anim` to pass. A
missing, malformed or empty plan fails. Declare replay cases in `ga.json` using action IDs and seeds.

```json
{
  "anim": {
    "cases": [
      { "id": "lower-sluice", "seed": 7, "prefix": [], "action": "lower" },
      { "id": "raise-sluice", "seed": 7, "prefix": ["lower"], "action": "raise" }
    ]
  }
}
```

Choose opening, later and busy rule states, and explicitly include the major outcome
ceremonies. The prefix uses legal Game API steps with fixed time to settle between turns.
At the target state the probe clicks a hit-tested `[data-ga-action]` on the actual page.
Each non-idle phase and action ID exposed at prefixes and observed endpoints needs a case.
A package with ten different destination IDs in one sampled state should exercise all ten.
Review any branch the authored cases never visit in a playable session.

- **Motion per action.** Render normal speed in a seeded acted and no-input pair on matched
  virtual presentation clocks. Read compositor pixels inside the world wrapper. Ignore
  marked HUD and suppress DOM/SVG lettering. Subtract the quiet signal at each sample and
  require the action-dependent signal to evolve by 96 ms after the initial 32 ms sample.
  A baseline mismatch fails the case. The minimum changed area is 24 CSS pixels or
  0.005% of the sampled world, whichever is larger, with an 18/255 channel delta.
- **Motion density.** Take eight visible-world samples at 32, 64, 96, 160, 224, 304, 600 and
  1008 ms. Compare each sample to its predecessor, starting at the pre-input frame. For
  idle density count changed pixels in the quiet view. For action density count changes
  in the action-dependent signal after subtracting quiet motion. Each share must reach
  four of eight samples above the same pixel threshold. A snap registers one sample.
- **Reduced motion.** Repeat with the OS preference emulated in the browser. Require a
  visible local cue at the 32 ms and 160 ms samples, no evolving action-dependent pixels
  above the same floor after 32 ms, and identical post-action rules snapshots in both modes.
  Author the local cue as a static reduced-motion equivalent.
- **Frame time.** Use a fresh real-clock browser context. Prime first-gesture initialization with
  one click, reset and replay the case prefix, then measure page frame delivery from the next
  pointerdown. The 900 ms span needs at least 24 frame samples, p95 ≤ 22 ms and a
  largest gap ≤ 100 ms. Confirm one budget miss with a fresh run and retain both samples
  in the report. The numbers are a headless smoke budget. Use the device profile for release.

The visual probe samples elapsed-time game animations and can miss motion between samples.
Pure CSS/compositor animations, embedded video, essential realtime traversal, live settings
changes, sound, and authored stages beyond the first second need separate review and profiling.
Judge acting, readable causality and the quality of the alternative through play and recordings.
