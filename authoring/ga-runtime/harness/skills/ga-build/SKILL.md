---
name: ga-build
description: Implement a Game-Anything game as static web files on the template kernel with deterministic rules, world input, window.__GA__, a headless RL environment and bilingual play from the first commit. Use at stage 7 of the harness. Not for choosing the game concept or visual direction.
---

# Build

Choose an engine explicitly when you run `npx ga init`. Start with `--engine scene` for a staged
world. Use `--engine 3d` when aiming, movement or scale depends on 3D. Every template
separates the kernel, rules and view.

```
game/index.html      full-screen world with an engine canvas and DOM controls
game/style.css       scene layout and world positioning
game/style-pack/     selected tokens, UI kit, engine styles and rendering recipes
game/ga-kernel.js    turns rules into window.__GA__ (do not edit)
game/rules.js        pure rules: init, actions, apply, status, progress, tags
game/i18n.js         loads the selected locale before starting the view
game/i18n/*.json     matching zh-CN and en tables for player-facing text
game/main.js         view: camera, world drawn from state, hotspots that follow world objects
ga.json             package metadata, locales and headless environment declaration
```

The template is world-first on purpose: keep its shape (world fills the screen, actions are
hotspots on world objects via `at`, words in bubbles and thin bands) and stage scenes with the
selected pack's artwork and UI components. Do not bring back a side panel, card list or button row as the main screen; the
`world` suite in `npx ga validate` fails it.

## Engines

| Template | Use it for | Init flag |
|---|---|---|
| [`scene`](../../kits/engine-templates/scene/) | Default for a staged 2.5D world. `phaser` diorama has floor-plane depth, a walking crew, portrait dialogue, on-object input and a staged milestone. | `--engine scene` |
| [`browser`](../../kits/engine-templates/browser/) | Small 2D scenes with a single camera frame and a few custom-drawn objects. | `--engine plain` (also the CLI default) |
| [`realtime`](../../kits/engine-templates/realtime/) | Timing and arcade games that need a clock, keyboard and touch controls. | `--engine realtime` or `--realtime` |
| [`3d`](../../kits/engine-templates/3d/) | Spatial movement, timed abilities and 3D interaction with a responsive cast. | `--engine 3d` |

For a diorama run `npx ga init <dir> --id <id> --title "<title>" --engine scene`. Read
[Engine notes](references/engines.md) for `phaser` version and renderer details, scaling a map
to a full game, and browser capture. The scene template forces Canvas for predictable headless
captures. Verify the actual pixels when changing renderer or introducing a new effect.

For timing-driven action, the realtime template runs one `__GA__.step` per 100 ms tick in
normal play and hands the clock to the harness in `?fast=1` or agent mode. `game/clock.js`
samples timestamped keyboard and touch edges before each tick. Keep the move buffer and
named cancel windows in `rules.js`, where `apply` and `tags` can share the same prediction.
Update the environment observation space when an action clock or queued input changes what
the player can do. Reuse the [action contract](../ga-animation/SKILL.md#realtime-action-contract)
for events, contact order and replay checks.

## Apply the chosen look

Pass the confirmed ID to `npx ga init <dir> --id <id> --title "<title>" --engine <engine> --style <pack>`.
For a matched reference, also pass `--style-overrides` with the confirmed palette role JSON.
Keep the exact owner choice in the frozen requirements. Build characters, terrain and
interactive props from this pack's pinned art family. Stage one playable moment against
its sample before expanding. Keep the buttons, HUD, panels, dialogue and results in the
supplied kit. Place targets over the visible world objects and use token roles for the
Canvas, `phaser` or 3D renderer view. [Style pack guide](../../kits/style-packs/README.md)

Run `npx ga art-check <dir> --only style --json` after each visual change. Fix the reported
rule IDs and rerun until the diagnostic passes. Run the browser with normal controls and
capture the first screen in both locales and sizes, a mid-play frame and the staged
result. Send the captures and matched sample to the art reviewer. Apply the review's
specific corrections and rerun both checks before adding more content.

## Rules layer (`rules.js`)

- Pure functions of `S` and the `tools` the kernel passes (`rand`, `int`, `pick`, `chance`,
  `log`). Never `Math.random`, `Date`, `performance.now`, DOM or timers in rules.
- `actions(S)` lists what the player can do now, each `{ id, ...data }`, with exactly one
  `idle: true` action (end day / wait). Ids are stable strings (`approve-3`, `rate-up`).
- `apply(S, a, t)` changes state. Put anything the view needs to animate into `S` as events
  (`S.events.push({ kind: 'default', loan: 3 })`) and let the view consume them.
- `progress(S)` is a careful player's closeness to winning (see ga-game-design).
- `tags(S, a)` returns `['K1:violate']` etc. exactly as the design says.

## Environment contract from the first commit

Use [activity first](../ga-game-design/references/activity-first.md) to name the capability
that gets stronger through the player's repeated actions. Keep one playable loop working
in the browser and headlessly from the first commit. When replacing the template scenario,
update `ga.json.env` and the corresponding `rules.env` hooks in the same change.
Follow the [Game API](../../kits/schemas/game-api.md) and [environment skill](../ga-environment/SKILL.md).

- Declare version 1, the observation and action spaces, and a capability card with a held-out
  evaluation and game-specific metrics. Keep every browser action on the same deterministic
  rules path as headless play. A standalone classic rules script can load in both without Node flags.
- Write `observe` as a projection of what the player can perceive or infer at the decision.
  Keep future draws, hidden events and seed/RNG state out of public task specs, observations
  and legal masks. Keep raw snapshots with the evaluator.
  In `counterfactual`, change those private values while preserving what the player can know.
- Use `task` and `setup` to exercise at least three difficulties that change play through
  mechanics such as budgets, timing or objectives. Reserve disjoint train and held-out seed
  ranges. Make every task terminate and have `verify` report trusted success, outcome and score.
- On each playable milestone, run
  `npx ga verify <dir> --only i18n,env,launch,determinism,world,life,notext`.
  This checks locale switching, task termination, hidden state, matching headless/browser hashes
  and the visible cast and world responses. Replay a task win and loss when changing a verifier.

## Bilingual play from the first commit

- Keep `ga.json.i18n` and both `game/i18n/zh-CN.json` and `game/i18n/en.json` in every package.
  Use matching, flat keys with nonempty values. Put the whole phrase in the table when
  interpolating values.
- Load `game/i18n.js` before the view and resolve `const t = await window.GAI18n` before
  rendering. Use `data-i18n` for static text, `data-i18n-label` for accessible names and
  `t(key, vars)` for dynamic HUD, hotspots, dialogue, errors, ceremonies and endings.
  Use stable IDs and message keys in rules so the same episode replays in either locale and headlessly.
- Keep the default locale in `ga.json.i18n.default` and the locale loader aligned. Serve the
  package over HTTP and check both `?lang=zh-CN` and `?lang=en` through the ending on desktop
  and phone layouts. Write startup and controls in both languages in `RUN.md`.

## View layer (`main.js`)

- Read `K.S` in `requestAnimationFrame` or the engine's frame callback. Keep `apply` independent of rendering.
- Mark the view dirty when state changes and batch redraws for the next paint. Never redraw per agent step or restore. Use `K.api.withoutNotifications` during speculative rollouts and apply the chosen move normally so the view receives its event.
- Animate toward state (tweens keyed by ids) so `?fast=1` and agent play never wait on animation.
- Every legal action is a DOM element with `data-ga-action="<id>"` calling `K.api.step(id)`:
  transparent hotspots positioned over the world object the action names (`at`), recomputed from
  the camera every layout. Only the idle action and rare global commands live in the HUD band.
  Real-time games may add an on-screen pad mirroring the keys; mark each pad button with
  `aria-keyshortcuts` (it then counts as direct control, not a panel button).
- Keep text in the DOM at ≥ 18 px at 1080p with ≥ 4.5:1 contrast. Canvas text only for labels
  that are also available in the DOM.
- Scale the canvas to the window with `devicePixelRatio` handled; keep the layout inside the
  viewport (no page scroll on desktop).

## Give the scene a cast

Use the [life kit](kit/life/README.md) from the first playable frame. The scene and 3D templates
ship local copies. If you choose a Canvas template, adapt the kit to its renderer from the
first playable frame. `phaser` and 3D renderer put illustrated, skippable dialogue over actors in the world and
give accepted actions a visible pose response. Start with a framed scene with layered
foreground, playable ground and background. Use an oblique diorama for board-like spaces
or a perspective camera where aiming, traversal or scale depends on it.

- Translate rules events into presentation cues. Give each actor a goal, a floor-space
  route and a look target. Visible roles need distinct silhouettes and readable idle, walk,
  work, react, celebrate and fail poses. Give each player verb an actor and a witness.
- Play at least one reciprocal NPC exchange in ordinary play. Place brief barks at their
  cause and keep the speaker and target in frame when timing and camera allow. Send only
  localized keys and public facts to the dialogue layer.
- Review both locales at player speed. Check action responses with dialogue skipped, while
  panning and at the smallest viewport. Clear presentation queues on reset or restore.
- Publish the current rendered cast and depth basis using the [life witness](kit/life/README.md#gate-witness).
  Use the life gate to check visible responses within 300 ms. Use a live review to judge
  the acting and the scene's staging.

## Traps that fail silently

- Audio: create or resume the `AudioContext` on the first click; before that `play()` is blocked.
- Background tabs stop `requestAnimationFrame`; time-based animation must use elapsed time.
- Replacing `innerHTML` drops focus and listeners; delegate clicks on a stable parent.
- Headless `Chromium` may use software WebGL. A created canvas and a ready API can coexist with
  a blank playfield. Run `npx ga validate` and open `qa/shots/render-0-start.png`.
- Lay out `phaser` hotspots after the camera has rendered, using its current matrix. Project the
  sprite's actual tweened position, including camera shake, before placing the DOM element.
- Reset and restore must discard view effects from the previous state. In `?fast=1` position the
  sprites and camera directly. A rules step may finish before the next engine frame.
- Fonts missing a glyph fall back silently; self-host fonts or use system stacks.

## Done when

Run `npx ga validate <dir>`, `npx ga playtest <dir>` and the full `npx ga verify <dir>` for
release evidence. Use `RUN.md` for startup and controls.
