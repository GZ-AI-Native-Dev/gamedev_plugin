# Export an editor project to the browser

Initialize with `ga init <package> --id <id> --title "<title>" --engine unity|godot`.
The sample sorts loads. Replace its rules, scene and locale copy with your own design.
Run `ga doctor` to check availability, follow the generated `RUN.md` to build, then
open the URL printed by `ga serve <package>`.
[Unity workflow](../../skills/ga-engine-unity/SKILL.md) · [Godot workflow](../../skills/ga-engine-godot/SKILL.md)

## Package and build

| Part | Location and responsibility |
| --- | --- |
| Editor project | The sibling workspace `.ga-tmp/engine-source/<package-directory>/engine/` holds source, import settings and the native bridge. |
| Web entry | `ga.json.entry` points to `game/web/index.html`. Keep generated loaders, WebAssembly and data beside it. Keep every browser dependency under `game/` so replay and the build digest include it. |
| Shared rules | The browser shell and headless environment both load `game/ga-kernel.js` and `game/rules.js`. |
| Browser shell | `game/engine-bridge.js` handles input, locales and render projections. The canvas and positioned DOM hotspots share one scene wrapper. |
| Locales and agent environment | Locale tables are in `game/i18n/`. Declare the environment in `ga.json.env` and describe its capability in `env-card.md`. |

## Rules and renderer handshake

1. Load the shared scripts and reset the rules with a seed. Publish the synchronous
   v1 `window.__GA__` before starting the native engine. The Unity bridge exports
   `GA_Frame` and `GA_Paint` from its `.jslib`. The Godot bridge uses
   `JavaScriptBridge.get_interface("GAEngine")`.
2. Read the current render projection and report the painted revision and cast.
   Keep `window.__GA_READY__` false and hide hotspots until the locale loads and
   the first paint matches the projection. The shell emits `ga:rules-ready` and
   `ga:first-paint` marks. Surface loader failures in the active locale and as page errors.
3. Wire real pointer, touch and keyboard events to legal actions on the drawn objects.
   Keep `data-ga-world`, `data-ga-art-stage`, `data-ga-action`,
   `data-ga-world-object` and `__GA_LIFE__` aligned with the scene after resize.
4. Advance rules on fixed simulation ticks with the kernel's seeded RNG. Keep native
   animation, physics and audio outside the authoritative rules. Synchronous
   `reset(seed)` and `restore(snapshot)` replace rules state and invalidate the view.
   Use the browser's monotonic clock for visual time, `?fast=1` for shorter presentation,
   and an immediate static cue under reduced motion. Declare reachable actions in
   `anim.cases`. Compare state hashes across browser locales and against headless runs.

Browser checks wait for API v1 and the native renderer's readiness when a readiness
flag is declared. Paused-clock checks also give fetch and WebAssembly compilation
wall time to complete. [Game API](../schemas/game-api.md) ·
[Browser readiness](../../cli/lib/runtime.mjs)

## Hosting and performance

- **Unity.** The template uses single-threaded WebGL, gzip and
  `PlayerSettings.WebGL.decompressionFallback` so ordinary static hosting can
  serve `.unityweb` files. Keep the generated Build files beside the entry. When
  serving precompressed artifacts directly, configure the matching `Content-Encoding`
  and use `application/wasm` for decoded WASM.
- **Godot.** Use the Compatibility renderer and the single-threaded Web preset.
  Keep the custom shell, JS, WASM and PCK together. After exporting, run
  `tools/compress-web.mjs` from the editor workspace with the absolute path to
  `game/web/`. The local server negotiates fresh `.br` and `.gz` sidecars.
  A static host can serve the original files or serve sidecars with the matching
  `Content-Encoding` and `Vary: Accept-Encoding`. Use `application/wasm` for WASM
  and `application/octet-stream` for PCK. Threaded exports require a secure
  origin with COOP and COEP.
- **Measure an actual export.** Budget 8 seconds to the first localized frame.
  Log artifact size, largest file, transferred bytes, build time and cold launch
  time. Track runtime memory separately. Check target device browsers for WebGL,
  touch and audio. Unlock audio on a real user action and keep the game playable
  when audio is unavailable. Record the browser and renderer with visual timing.
  To use an installed Chrome when bundled Chromium uses software rendering,
  run `GA_CHROMIUM_CHANNEL=chrome node harness/cli/ga.mjs verify <package>`.
  [Submission limits](../../../CONTRIBUTING.md#submission-steps)

## Canvas-only web exports

Set `"presentation": "canvas"` when all visible play copy is drawn on the canvas.
Publish the API early and keep the first-paint handshake. After readiness, the
render gate looks for a visible canvas with motion and no visible DOM text.
Declare a version 2 `inputWitness` that uses real keyboard or canvas input and
proves a state transition. Seeded reset and the scene's first playable action
remain required. Enabled agent claims still need the shared rules and browser
parity. Locale checks inspect HTML language and compare legal moves and results
across the declared locales and platforms.

DOM-only copy, readability and geometry diagnostics report inapplicability
where declared. Review the actual canvas text and touch targets in the rendered
game and keep first-look and play evidence for the current build.
[Canvas accessibility](../../skills/ga-accessibility/references/canvas-equivalents.md) ·
[Verification declarations](../schemas/game-api.md#default-suite-declarations)

## Verify the export

Run `ga verify <package> --only launch,render,input,determinism,restart,i18n,env,world,life,anim,notext`
during development, then run full verification on the release candidate.
From the source checkout, use
`GA_TEST_GODOT=/path/to/Godot node --test harness/cli/test/engine-godot.test.mjs`
to test a real Godot export. The Unity regression test uses a mock export.
A real Unity build requires an activated editor.
