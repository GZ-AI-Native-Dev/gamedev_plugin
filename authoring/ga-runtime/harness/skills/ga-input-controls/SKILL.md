---
name: ga-input-controls
description: Design, implement and test stable input bindings for a Game-Anything browser game. Use for keyboard, pointer, touch, gamepad, remapping, stuck controls and phone adaptation. Not for deciding game physics or writing the first-play flow.
---

# Controls and mobile play

Start with the first action a player must make, the busiest moment and the fastest recovery. Write a
binding sheet before wiring devices. For each action record the rule ID and parameters, the mode where
it works, the trigger edge or repeat rule, supported bindings and the displayed prompt. In an original
sorting game, moving a tray takes `move-tray` and a destination ID. A tap on a shelf, a keyboard selection
and a drag release can all submit that destination. Name the selected tray and show where it will land.

## 1. Route gestures through one action boundary

1. Keep menu, pause and play contexts explicit. For each active input, track which source owns it.
   Distinguish pressed this tick, held and released. Repeat only declared continuous or menu actions.
   Test a fast tap between simulation ticks and a held key when a menu opens. Clear held and queued
   input on blur, lost pointer capture, device disconnect, seat change, reset and restore. Treat
   pointer cancellation as cancellation of the gesture. Keep default browser shortcuts and navigation
   outside the play surface operational. For an action with a buffer, set its lifetime in simulation
   ticks. At expiry, at the final valid tick, and after pause, assert whether it fires and count at
   most one commit per buffered press.
2. Send discrete actions through the same normal dispatch for all devices, with the same legality
   test and feedback. Use tick-stamped inputs when timing decides outcomes. Convert pointer coordinates
   from the current canvas bounds and camera into the actual world target. Test at both edges after
   resize. For a twin-stick or virtual-stick action, a radial dead zone of 0.15 of full scale is an
   initial trial. Measure drift on released hardware, rescale the usable range, and check diagonals
   and near-threshold input. Declare any parameter quantization used by the rules.
3. For remapping, group conflicts by active context and local seat. Offer cancel, swap or restore
   defaults as appropriate. Update every prompt from the resolved binding and reload to check that the
   map persisted. Make an essential action reachable without precision drag or a simultaneous chord.
   Use the [accessibility controls and pause checklist](../ga-accessibility/SKILL.md#operate-the-world).

## 2. Adapt the play surface

Play the opening, one busy section, the result and retry at 1280×800 and 390×844 or the declared
smallest phone viewport. Test both base locales and any other shipped locale. Keep phone controls in
reach with actual touch targets of at least 44×44 CSS px as the harness design target. Reserve space
for system safe areas and the longest caption. Move the HUD off the active object before shrinking
the world. Use device pixels for canvas sharpness and CSS pixels for hit areas. Recompute hot spots
on orientation or viewport change. Limit gesture overrides to the play regions that use them. When
an element can receive both pointer-up and the subsequent click, use one commit path. Check a real
phone with browser chrome expanding and collapsing, and the soft keyboard if text entry belongs in
play.

| Gesture or interruption | Observe in normal play |
| --- | --- |
| Tap twice rapidly | Exactly the two intended actions, or one if the second is already illegal |
| Drag away then cancel | Selection clears or returns to its prior state and the action is uncommitted |
| Hold through blur or pause | Play returns with neutral controls and a fresh press works |
| Switch locale or rotate | The same legal targets stay reachable and focus/selection remains coherent |
| Rebind then reload | The current prompt matches the new binding and the old one behaves according to the new map |

## Checks

```sh
ga validate "$game" --only input,i18n,a11y
ga record "$game" --serial --trusted-input
```

Set `game` to the package directory. Use `data-ga-action` for ordinary clickable actions. For timed
keys, drag, pointer lock or text entry, declare a version 2 [live input witness](../../kits/schemas/game-api.md#live-input-witness).
Use a case with real browser gestures and an observable state field that changes as expected. For an
analog drag, the current `axis` driver dispatches mouse movement. Test native touch and supported
gamepads separately on real hardware. Record device, viewport, locale, seed, input, submitted action
and observed state. Compare an equivalent normalized action trace with the headless run. Give the
visual reviewer four bilingual opening views, mid-play and result, including any changed touch layout.
