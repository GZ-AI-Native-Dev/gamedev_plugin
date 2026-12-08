# Native controls for a Canvas game

Give each essential scene action a native browser control, and give the player
access to the scene information needed to choose it. In **Kiln Bell**, the kiln
stays visible while the player cools a batch and calls the attendant. A second
pull can chill a batch that was already ready. The vent, bell and gauge are in
the drawn scene. The bench has native buttons, a heat readout and a caption
for the latest event.

## Give the scene an operable counterpart

1. **Share the action and the rule.** Pointing at the scene, activating a
   native button with Enter or Space, and tapping it with one thumb must call
   the same handler with the same stable action ID. Check legality in the
   rules. Keep symbols, labels, input coordinates and preferences in the view.
   Use `data-ga-action` on the active controls. Place the actual world hit
   target on the object and tag its DOM representation `data-ga-world-object`
   when it is visually anchored there. The
   [canvas target adapters](../../ga-ux-flow/kit/README.md#anchor-to-a-canvas-object)
   show how to project a moving target into CSS pixels.
2. **Synchronize focus, name and value.** Update the native control in place
   while its action still exists. Name it with the translated verb and object.
   Expose the deciding quantities and relationships, such as current heat,
   release range and moves left, as readable text. Give a focused world target
   a visible outline and keep it clear of the HUD. If a choice disappears,
   move focus to the next useful control, such as Retry, and let the player
   read the outcome. Skip decoration in the accessibility tree. Keep essential
   indicators available in text before marking a canvas `aria-hidden`.
3. **Put the same controls in one-thumb reach.** Offer both hands, keep the
   world and physical arrow meanings steady, and accommodate safe areas and
   orientation. Use the 44×44 CSS px harness target and space adjacent taps.
   When an object needs a drag, a chord or simultaneous contacts, supply a
   sequential way of making the same decision, such as select then place. Use
   a release or ordinary click to commit. Cancel interrupted gestures and
   verify the result matches the corresponding pointer action.
4. **Pause through the difficult beat.** Provide a reachable control and a
   keyboard route. A modal dialog can constrain focus while the game is paused.
   Resume explicitly and return focus to the opener or another useful control
   if the opener disappeared. Freeze elapsed simulation time, in-game cues,
   deadlines and delayed state updates. Clear held inputs and reset the time
   baseline before resuming. In a turn-based game, verify that no move queued
   behind the pause can commit. For a realtime game, pause just before a
   deadline and wait past it in wall time.
5. **Caption the information that changes the next move.** Localize the
   speaker or source, direction when meaningful, and consequence. Keep
   caption display independent of mute. Announce a committed event once on a
   status region and give the player a stable last-event line to reread.
   Keep high-frequency meters readable on demand and out of that live region.
   Play past a warning with sound off and compare the choice and result.
6. **Scale text and reflow the controls.** Leave browser zoom enabled. Test it
   separately from the game's text-size control. At 200% and the narrowest
   supported size, allow wrapping or vertical scroll, with focus scrolling
   the control into view. Recompute projected hit boxes after zoom or resize.
   Set text and tap sizes in CSS pixels, independently of the canvas
   backing-buffer resolution. Review labels, mirroring, mixed scripts and long values with
   the [complex text recipe](../../ga-localization/references/complex-text.md).

## Match the manifest to the rendered UI

- **Canvas world with visible native UI.** Use the DOM presentation when the
  ready-state screen renders DOM text. A labelled button at a projected target
  or on a reachable bench can serve keyboard, pointer and touch. Its native
  `click` handler covers keyboard activation, so avoid also applying the move
  on the button's Enter/Space keydown. When using a separate canvas pointer
  handler, have it call that same commit function.
- **Canvas-only export.** The ready-state surface must have a visible canvas
  and empty rendered `document.body.innerText`. Use native focusable overlays
  with translated accessible names for equivalent actions, with an observable
  focus mark. Test essential state and focus directly with assistive
  technology. Use DOM presentation if you add rendered DOM prompts or captions.
  Reserve a version 2 `inputWitness` for the actual canvas and keyboard routes
  in the export. [Web export contract](../../../kits/engine-templates/README.md#canvas-only-web-exports)

For example, the following witness focuses the real vent button, activates it
and checks an observable rule transition from 90 to 72. The pointer case can
use a `click` on the same button or a `click` on the actual canvas with the
vent projected relative to the canvas element at the verifier's viewport.
The Kiln Bell manifest uses that canvas route at 1280×720. A targeted keyboard
witness supplies focus itself, so exercise the real Tab path separately.

```json
{
  "version": 2,
  "cases": [{
    "id": "keyboard-vent",
    "seed": 17,
    "events": [{"kind": "key", "target": "[data-ga-action=vent]", "key": "Space"}],
    "expect": {"source": "state", "path": ["heat"], "equals": 72}
  }]
}
```

Store the object under `ga.json.inputWitness`. Preserve `?lang=`, the in-game
language picker and the current run when switching. Translating an action
label leaves the action ID and its results the same. [Game API](../../../kits/schemas/game-api.md#live-input-witness)

## Play and compare

To reproduce the recipe in any workspace, place a heat readout and three
native buttons beside a simple cutaway of the kiln. Start the seed-17 case
at 90 heat. Vent lowers heat by 18, Wait lowers it by 3, and the shift ends
at three moves. Ring succeeds at 55–72 heat, inclusive. Use the stage paint
only to show the current heat, the active objects and the result.

Set the package path and run the following command from the repository root. Open the printed entry with
`?seed=17&lang=zh-CN` and `?seed=17&lang=en`.

```sh
copy=./path/to/kiln-package
node harness/cli/ga.mjs serve "$copy"
```

| Seed 17 route | Expected rule result |
| --- | --- |
| `vent`, `ring` | `won`, heat 72, two moves, batch packed |
| `ring` | `lost`, heat 90, one move, batch too hot |
| `vent`, `vent`, `ring` | `lost`, heat 54, three moves, batch too cold |
| `wait`, `wait`, `wait` | `lost`, heat 81, three moves, shift closed |

Repeat the informed and poor routes using Tab/Shift+Tab and Enter/Space,
canvas pointer where applicable, and the left- and right-hand touch layouts.
After the first Vent, pause, switch or change presentation settings in separate
trials. Open and close the pause without making a move. The same state, status,
phase and legal IDs should remain, then the matching action should produce the
same ending. Keep the same seed on Retry. If an assist intentionally changes a
scenario parameter, record it in the replay and test both a good and a poor
choice under that configuration. [Paired replay checks](sources.md)

```sh
copy=./path/to/kiln-package
node harness/cli/ga.mjs verify "$copy" --only input,i18n,a11y --json
```

| Evidence | What to observe |
| --- | --- |
| `input` | Live browser events reach a normal control and change the declared game-state field. Physical touch and full keyboard traversal each need a play run. |
| `i18n` | Replay state, phase, legal IDs and result match across declared locales. DOM mode samples layout and visible copy and probes recognized live switches on the informed route when applicable. Canvas-only mode skips DOM script/layout diagnostics and the live switch probe. Verify the rendered words and all switch directions by playing. |
| `a11y` | DOM mode samples text size, measurable contrast and touch target sizes at opening and after one API-driven action. Canvas-only mode returns `NOT_APPLICABLE`. Pixel contrast, focus order, actual announcements, pause, captions and zoom need direct review. |
| Viewport simulation | On 1280×800 desktop and 390×844 phone, check both original locales. Capture opening, a decision with focus and visible caption, and the result. Repeat narrow and at 200%, including browser zoom, and inspect glare or backdrop contrast directly on the rendered pixels. |
| Actual assistive technology and devices | Record device, OS, browser, assistive technology and versions separately. Read the goal and current heat, activate Vent, hear the changed heat or read the updated readout, pause and resume, ring the bell, then retry. Record the actual spoken strings, accessible names, focus positions and action IDs. Repeat on a physical phone with one thumb, including an interrupted input, and with caption-only play. |

For each barrier, record the build, viewport or device, locale, seed, action,
expected behavior, exact observation and local evidence path. Repeat the same
case after repair and retain both results. Record browser, device and visual observations for the package you test.

Reference for keyboard, focus, resize, drag alternatives and status messages.
[Web Content Accessibility Guidelines 2.2, Recommendation of 12 December 2024](https://www.w3.org/TR/2024/REC-WCAG22-20241212/)
· [Document License, 2015](https://www.w3.org/copyright/document-license-2015/)
