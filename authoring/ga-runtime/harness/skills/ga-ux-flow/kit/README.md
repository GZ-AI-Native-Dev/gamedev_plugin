# First-minute tutorial kit

Put the goal on the first interactive frame. Point to the real control. When the rules accept the action, show what changed beside the object and point to the next action. The scene stays visible and the overlay passes input through. Players can dismiss the guidance and replay the opening.

## Put the opening in JSON

`version` is 1. `goal`, `prompt`, and `confirm` are keys in both of the game's locale tables. Steps are ordered. Each `action` is a stable game action ID. Use `target` when the anchor has a separate ID. An empty `steps` array disables the kit.

```json
{
  "version": 1,
  "goal": "tutorial.goal",
  "steps": [
    { "action": "pull-lever", "prompt": "tutorial.pull", "confirm": "tutorial.aligned" },
    { "action": "clear-signal", "prompt": "tutorial.clear", "confirm": "tutorial.green" }
  ]
}
```

Give the player one useful action immediately. Set `ga.json.onboarding.firstAction` to the first step's action ID. Keep a second legal, labelled action available after the first one, with its prompt near the control. `tutorial.skip` and `tutorial.replay` belong in both the Simplified Chinese and English tables. The [railway demo](demo/index.html) contains a working script and both tables.

## Wire it to rules and input

Copy `tutorial.mjs` and `tutorial.css` into the browser package. Load the style pack's `entry.css` first, then `tutorial.css`. The kit uses the pack's surface, ink, accent, success, type, borders, radii, shadows and idle timing. Place the overlay outside any transformed or clipping ancestor. Set `--ga-tutorial-inset`, `--ga-tutorial-goal-top`, `--ga-tutorial-control-top`, `--ga-tutorial-scrim` or `--ga-tutorial-layer` on its mount when the game's HUD needs space.

```js
import { createTutorial } from './tutorial.mjs';

const guidance = createTutorial({
  script,
  strings: localeTable,
  onReplay: () => resetGameToOpening(),
});

function applyPlayerAction(id) {
  const accepted = applyRules(id);
  if (!accepted) return;
  renderGame();
  guidance?.actionApplied(id);
}
```

Call `actionApplied` only after the requested action changed the world. A click, an animation timeout, an invalid input, and an idle tick are insufficient. For an asynchronous action, call it when the rule transition commits. Confirmation persists beside the next prompt until that step succeeds. The last confirmation remains until replay or dismissal by the host. An unexpected action leaves the current instruction in place. Design the opening so the prompted action remains available after other legal input, or let the game dismiss guidance when an alternate path makes that step irrelevant.

The default anchor is an enabled DOM control with `data-ga-action`. The control needs visible text or a linked `data-ga-label-for` label. Keep normal pointer, keyboard and touch handlers on the game control. The kit adds `data-ga-goal`, `data-ga-prompt`, and `data-ga-confirmed` to the visible guidance. A polite live region announces the prompt and confirmation. The kit leaves focus with the game. If the game hides a focused action, move focus to the next useful control. The pointer stays visible with reduced motion and its pulse stops.

- `start()` resets the guidance. Call it after a game-owned reset.
- `skip()` clears the guidance and preserves the run. The kit's skip button calls it.
- `replay()` calls the synchronous `onReplay` callback, then starts the script. Restore the opening world before that callback returns.
- `setStrings(table)` updates the visible copy while retaining the current step. The game owns `document.documentElement.lang` and language selection.
- `destroy()` removes the overlay, resize listener and animation frame.

## Anchor to a canvas object

Supply `targetFor(id)` returning a viewport rectangle with `left`, `top`, `right`, and `bottom` in CSS pixels. Return `null` when a target is offscreen or unavailable. The kit follows the current target each rendered frame.

```js
import { phaserTarget, threeTarget } from './canvas-targets.mjs';

const getLeverRect = phaserTarget(scene, camera, () => lever.getBounds());
const getSignalRect = threeTarget(renderer.domElement, camera, signal, { width: 64, height: 56 });
// Pass one resolver for the scene in use.
const targetFor = (id) => id === 'pull-lever' ? getLeverRect() : null;
```

- `phaser` adapter targets the harness's `phaser` 4 renderer and takes world-space bounds after the camera has rendered. Use a custom resolver for `phaser` 3 or a target drawn with a nonstandard scroll factor.
- The 3D renderer adapter projects the origin of an `Object3D` through a camera that fills the canvas. Add a child anchor when the object's origin is away from the hit point. Supply a custom resolver for a split viewport or use the resolver to suppress occluded targets.
- Canvas integrations still expose real focusable DOM action controls on the projected objects for keyboard, touch, and the browser checks. Use the projected rectangle to place the control and wire it to the same accepted-action handler as native scene input. Use a CSS-scaled canvas with no border or padding for both adapters.

## Play and test

Serve the checkout on loopback from the repository root.

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Open `/skills/ga-ux-flow/kit/demo/?pack=ink-and-paper&lang=en` or `/skills/ga-ux-flow/kit/demo/?pack=bold-comic&lang=zh-CN`. Either pack accepts both languages. The demo uses the packs' palette and UI theme with system font fallbacks. It draws its own world and needs no asset downloads.

Run `node --test --test-concurrency=1 harness/cli/test/tutorial.test.mjs` from the checkout. It runs the existing first-minute check on two copies of the same playable build. Only the tutorial script differs. For an authored game, use `node harness/cli/ga.mjs verify <package> --only onboarding`.
