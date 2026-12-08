---
name: ga-qa
description: Run the Game-Anything long-session browser diagnostic for resource leaks, missed input, late frame drops, save/restore, language switching and content repetition. Use before handing off a longer playable build. Not for first-screen comprehension or art review.
---

# Long-session play

Run one fresh the verification browser session per profile against the same playable build. Use
1280×800 desktop and 390×844 touch with 4× CPU slowdown. Run the profiles in
sequence for 30–60 minutes each. Use the normal URL and pacing. Keep the build
unchanged during the run. Leave an hour for the default run.

This is optional evidence for **Opens and plays**. Include the report and build
digest with that check when you investigate a long-session issue or verify a fix.
Keep the normal release checks and the [play-first acceptance session](../game-anything/references/acceptance.md).
Use soak results to reproduce failures and confirm regressions. For experience changes, start
from what the player reported during play or from the reviewer's provisional play review.

## Run a session

Run the standalone module from the checkout root. Redirect stdout to save the report and
stderr to retain the timed progress log.

```sh
node --input-type=module - <dir> <<'JS'
import { loadPackage, openBrowser, serve } from './harness/cli/lib/runtime.mjs';
import { formatSoakReport, soakSuite } from './harness/cli/lib/soak.mjs';

const pkg = loadPackage(process.argv[2]);
const server = await serve(pkg.root);
try {
  const browser = await openBrowser();
  try {
    const result = await soakSuite({ pkg, browser, base: server.base, progress: console.error });
    console.log(formatSoakReport(result));
    // Use JSON.stringify(result, null, 2) for the action trace and raw counters.
    process.exitCode = result.status === 'PASS' ? 0 : result.status === 'FAIL' ? 1 : 2;
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
JS
```

The default policy favors legal moves it has used least often in the current
episode and breaks ties by seed and turn. For an authored late-game route, pass
`{ seed, actions: [...] }` as the second argument to `soakSuite`. Supply a complete
route through a result, using actual action IDs in order. Choose a route that
visits the scenes or transitions at risk. Both profiles use the same seed
and policy. Every move uses a desktop click or a phone tap on the matching
`data-ga-action` target. Full runs give the ending at least 1.5 seconds on screen
before restarting through the Game API on the same page. `durationMs` selects
30–60 minutes per profile. An explicit
`smoke: true` runs a short rehearsal with fixture timings. The rehearsal report
carries no player-check evidence marker.

Mid-session the diagnostic writes a snapshot to JSON, takes another real move,
restores the JSON and repeats the move. It compares state, outcome, phase,
legal actions and the restored snapshot. This exercises the Game API save
contract. Product-specific save menus, disk persistence and crash recovery need
their own playtest. The diagnostic also uses the visible language control to
switch to the other locale and back, preserves the active episode and checks for
changed visible text. A successful locale switch that navigates covers locale
resume. It leaves continuous resource retention unassessed.

## Read the report

- Frame pacing comes from animation-frame intervals throughout play, with
  sample counts, median, p95, maximum and intervals above 50 ms. The report
  flags repeated late windows above the existing performance target. the verification browser
  measurement pauses are excluded. The histogram rounds up to one millisecond
  and groups intervals from 250 ms onward. The maximum remains uncapped.
- Each checkpoint records the verification browser's post-GC JS heap, embedder heap and
  backing-store bytes, DOM nodes and JS event listeners. Audio context and node
  counts come from actual Web Audio lifetimes. The report says when the route
  created no audio nodes. Compare matching scenes in the action trace before
  attributing growth to a specific object.
- The first checkpoint after opening is the growth baseline. A metric is
  flagged when it exceeds both its absolute allowance and 20% growth and
  continues growing across the final three samples. Values and limits stay in
  the JSON. The allowances are 1 MiB for each memory counter, 100 DOM nodes,
  eight listeners, eight audio nodes, one audio context, and eight objects per
  reported game pool.
- Record when the route last delivered new content. A plateau means at least
  the last third elapsed without another first discovery while play continued.
  A single route only establishes what it reached. The fallback phase/outcome
  markers estimate progression without a catalogue of encounters or locations.
- A human still judges fatigue, curiosity and the moment they would stop.
  Watch the same route on the same build and note when the player last saw
  something new, repeated an action without interest, or chose to leave.

These desktop and phone results describe the host browser. The phone profile
emulates viewport, touch and CPU speed. Keep measurements from physical devices
alongside the report when mobile thermal or GPU behavior matters.

For more precise content and scene-object counts, expose a read-only
`window.__GA_SOAK__()` from the view. Return
`{ contentIds: ['workshop-floor'], retainedObjects: { particles: 12 } }`.
Use stable content IDs for currently revealed authored locations, encounters,
items or events. Count live objects from the real engine containers, retaining
consistent pool names and reporting zero for an empty pool. Omit either field
when unavailable. the verification browser heap and DOM counts still run without the witness.

Save the JSON and plain report together. Reuse the same build, locale, seed,
profile, input timing and route while diagnosing the result. After a fix, repeat
the route on the new digest and compare the same checkpoints. Treat a shared
machine timeout as unmeasured and rerun it once.

The timed observations, baseline comparison and fatigue log draw on the
