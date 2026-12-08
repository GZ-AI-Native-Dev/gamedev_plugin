# Wrap an existing browser game

`ga wrap` copies a playable HTML5 export and gives agents a seeded reset, discrete moves,
observations, reward and episode endings. The original entry stays available under
`game/source/`. The wrapper **adds no domain ground truth**. It reads the game's controls and
score from the adapter you supply. Each output includes an `env-card.md` with its replay scope.

## Try it

Run these commands from the Game-Anything checkout with the verification browser installed.

```sh
ga='harness/cli/ga.mjs'
node "$ga" wrap --probe ./my-html5-export
node "$ga" wrap ./my-html5-export --out ./wrapped-game --adapter ./adapter.json
node "$ga" validate ./wrapped-game --only determinism
```

Use a new output directory whose parent exists. Probe prints JSON with a draft `adapter`, candidate
canvases and score text, and the actions that coincided with changes during 32 random moves.
Keyboard probing can see listener source but cannot read closed-over key maps. A changing screen
can come from elapsed time. Confirm the controls, score, ending and observation before training.
Without `--adapter`, wrap uses the inferred draft, ends episodes at the step cap and records the
inference in its output. Its fallback state is the page text when no canvas was found.

## Adapter JSON

```json
{
  "entry": "index.html",
  "frameSkip": 4,
  "frameMs": 16.666666666666668,
  "warmupFrames": 2,
  "maxSteps": 300,
  "actions": [
    { "id": "wait", "idle": true },
    { "id": "left", "events": [
      { "type": "keydown", "key": "ArrowLeft" },
      { "type": "keyup", "key": "ArrowLeft", "frame": 3 }
    ] },
    { "id": "tap", "events": [
      { "type": "pointerdown", "target": "#field", "x": 0.5, "y": 0.4 },
      { "type": "pointerup", "target": "#field", "x": 0.5, "y": 0.4, "frame": 1 }
    ] }
  ],
  "canvas": { "selector": "#field", "width": 96, "height": 96 },
  "state": { "expression": "window.game.visibleState()" },
  "score": { "selector": "#score" },
  "done": { "selector": ".game-over, .game-won" },
  "win": { "selector": ".game-won" }
}
```

- Include exactly one idle action with no events. Other actions list events in order. Events default
  to frame 0 and run before that frame advances. Keyboard events default to the document and can
  specify `target`, `code` and legacy `keyCode`. Pointer, mouse and touch events need an element
  selector. Coordinates are fractions of its displayed size and default to its centre. Inputs are
  synthetic. Games that require trusted events or multiple simultaneous pointers need a different adapter.
- Provide `canvas`, `state` or both. Canvas observations contain the requested width, height and
  a base64 PNG of the native 2D canvas scaled to those dimensions. State expressions run in the
  game page and must return finite JSON. A state selector reads text, or the named `attribute`.
  Keep observations limited to what a player can see at the decision.
- Reward is the change in score, or zero when there is no score reader. A score selector reads
  numeric text. An expression can return any finite numeric score. Done and win selectors test
  whether a matching element exists. Their expressions must return booleans. A completed episode
  is a loss unless `win` is true. Reaching `maxSteps` without a game ending is a draw in the
  environment protocol. The v1 browser status reports that horizon as `lost` and the observation
  records `outcome: "horizon"`.
- The shim controls `Math.random`, `Date`, `performance.now`, `setTimeout`, `setInterval`
  and `requestAnimationFrame`. Reset makes a fresh page realm and empty per-episode storage,
  then runs `warmupFrames`. Frame length defaults to 1/60 s. Timers due in a frame run before its
  animation callbacks. The wrapped view disables CSS animation and transitions so they do not move
  on wall time. Games that use their completion events for rules need a different export.
  Snapshots restore by replaying the saved seed and moves.
- Use `"audio": "disabled"` only when the game can run with no WebAudio constructor and sound
  has no effect on rules. This keeps the audio decision explicit in the environment card.

The generated package exposes the v1 browser API as `window.__GA__`. The browser-backed environment
uses the same JSON Lines and loopback HTTP protocol as native packages, with a single `player`
seat. Reset takes a seed. Use the same CLI to reset and compare wrapped episodes.

```sh
printf '%s\n' '{"id":1,"op":"reset","params":{"seed":7}}' | node "$ga" env ./wrapped-game
node "$ga" arena ./wrapped-game --policies random --seeds 7,11,23
```

Imported games have no authored difficulty scale, so `ga window` and task splits are unavailable.

## Compatibility and limits

Use a trusted local export with classic scripts and a synchronous 2D rule loop. The wrapper
inlines classic scripts and local stylesheets for reset. Bundled scripts must work without
`document.currentScript.src`. The browser runner blocks external requests. Network APIs,
Web Workers, WebAudio in the default mode, media playback and WebGL/shader clocks are rejected.
Remote assets, module scripts, asynchronous loaders, cross-frame state and browser features
outside the virtual clock are unsupported. Games that depend on image or font arrival need a
synchronous equivalent. A blocking error or observation drift fails the build when exercised.

Determinism checks compare sampled trajectories with the same verification browser and host configuration.
Browser versions, fonts, layout and 2D rasterization can differ across machines. The checks
do not certify every action path. The adapter adds no knowledge tags, leakage proof, held-out
tasks, difficulty curve, informed policy or release approval. Native `ga verify` continues to
require shared Node rules and the full environment declaration. Keep the upstream licence and
asset notices if you distribute a wrapped export.
