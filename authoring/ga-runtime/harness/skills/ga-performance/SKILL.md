---
name: ga-performance
description: Diagnose a slow opening or uneven browser play on laptop and phone. Pick a repeatable route, measure response sizes and frame pacing, and fix the expensive part of the scene. Not for grading a game’s visual direction.
---

# Smooth browser play

Use this diagnostic when the first scene loads slowly, an effect hitches, or the slice adds a heavier camera, crowd or asset set. Its results support **Opens and plays**. A technical artist owns the size and appearance of the assets, and an engine programmer owns loading, frame pacing and renderer counters.

1. Use the current playable build at normal speed. Keep the same seed, opening and action route for before and after. Include a move that starts the effect or reaches the busiest scene you are investigating. Run the laptop and phone profiles serially.
2. Read the first playable frame, opening downloads and idle and play frame times. Check the heaviest responses and record the route. For a 3D renderer, collect its actual draw calls, submitted instances and resident texture estimate from the same frames.
3. Pick the largest measured cost. In a browser trace, look for long script tasks, layout and garbage collection. Use renderer counters and a graphics capture to check whether drawing or resolution dominates. Change one thing and rerun the route. Preserve the opening goal, action response and signature moment.
4. On a phone, try a cold opening, the busiest move and a longer run with audio. Record the browser, device, renderer, and where anything hitches. A CPU slowdown on the host is a comparison profile. The phone supplies its own GPU, memory, browser and thermal behavior.

Run:

```sh
npx ga validate <package> --only perf --json
```

During rollout, call the module directly from the harness checkout:

```sh
node --input-type=module - <package> <<'JS'
import { loadPackage, openBrowser, serve } from './harness/cli/lib/runtime.mjs';
import { perfSuite } from './harness/cli/lib/perf.mjs';

const pkg = loadPackage(process.argv[2]);
const server = await serve(pkg.root);
let browser;
try {
  browser = await openBrowser();
  const report = await perfSuite({ pkg, base: server.base, browser });
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.status === 'PASS' ? 0 : 1;
} finally {
  await browser?.close();
  await server.close();
}
JS
```

Tune the route and mark the opening as described in [Browser measurement](references/measurement.md). Choose a fix from the [renderer and loading recipes](references/recipes.md).

The harness tests exercise a small Canvas opening, missing play evidence, and an expensive WebGL effect. Run them with `node --test --test-concurrency=1 harness/cli/test/perf.test.mjs`. To inspect the expensive case directly, run `node harness/cli/test/fixtures/perf-over/materialize.mjs <new-directory>` and profile that directory. The fixture generator creates the oversized responses in the new directory.
