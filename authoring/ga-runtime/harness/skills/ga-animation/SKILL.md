---
name: ga-animation
description: Produce character animation, world VFX and staged sequences for a Game-Anything game. Use when designing motion in the vertical slice, adding action clips and ceremonies, or diagnosing motion in playable builds. Not for independent art verdicts.
---

# Animation and VFX

At art planning, pick one frequent verb, one world warning, and one consequential outcome from
the actual loop. For each, identify who acts, what gets touched, what the player reads, and where
the camera can see it. Block one of each with placeholder art before buying or generating sheets.
Keep actor feet, contact marks, dialogue anchors and effects in the same world space.

1. In `design/animation.md`, record the state and transition table, elapsed-time charts and
   motion alternatives. In `design/assets.json`, give each clip its facing, view size, pivots,
   source and licence. List sound IDs against the same contact times. [Planning and timing](references/planning.md)
2. Play the core verb from input through first acknowledgement, contact and recovery, then play
   it again during recovery. Let the rules commit synchronously. Read events into the view and use
   the H2 cast for paths, idle life and actor state. [Character animation](references/characters.md) · [Drop-in kit](kit/README.md)
3. Stage the result at the prop. Give the principal silhouette and contact effect priority over
   ambient motion. Run the largest ceremony with the controls still reachable and with motion
   reduction enabled. [VFX recipes](references/vfx.md) · [Staged sequences](references/sequences.md)
4. Save short captures at normal speed for the vertical slice and for changed milestone clips.
   Include the busy scene, repeated input, one win and one loss, and both motion settings. Log
   actual frame-time distributions with device and viewport. Declare `anim.cases` and run
   `npx ga verify <game-dir> --only anim`. Judge anticipation, material and
   timing in motion during art polish. [Motion gate and performance](references/verification.md)

Tie motion to rule consequences such as a taut line, a slipping clutch or rising water. Keep
presentation clocks and cue RNG outside the headless engine and keep player-facing copy in the
locale tables. The win, loss and resulting legal actions stay identical when a sequence is
skipped or the motion preference changes.

The shared kernel offers `api.withoutNotifications(fn)` for synchronous speculative search.
It suppresses `K.on` view callbacks inside the scope while keeping reset, step, snapshot and
restore semantics intact. Restore the search snapshot inside the scope, then apply the chosen
move normally so the view receives its step event. The scope restores notifications on exit,
including when the search throws. Games using a copied kernel can pick up the updated kernel
when they next refresh their template code.

Position a floating label at its anchor and animate its offset with `transform: translate(...)`.
Changing `left` or `top` every frame can cause layout. Advance particles, camera nudges and
transient cues from the game's animation frame clock so their timing follows the rendered action.
Create and reuse the `AudioContext` at load where supported. Resume it from the first trusted
pointer or keyboard gesture, including a touch, so it satisfies the browser's autoplay policy.
Keep decoding and audio graph construction out of action handlers when possible.

## Start from the kit

Choose the action's material and use its [motion preset](kit/README.md#match-the-timing-to-the-material).
Choose an animated GLB with native clips, a sprite atlas or articulated parts based on the
actual style and tools. Check the first travel, contact and reaction in a playable scene.
Review normal and reduced motion side by side with the same rules result. The
[local workshop](kit/README.md#open-the-workshop) shows the comparison. Use the
[rigger and animator paths](references/tool-paths.md) when assigning the work.

The paired pixel probe advances JavaScript on a virtual clock and disables CSS animations
and transitions in its capture pages. Drive world motion required by the gate from the
render loop. The separate live frame-time probe runs with the game's normal CSS.

## Realtime action contract

Switchyard in [`realtime`](../../kits/engine-templates/realtime/) is a running example. `game/rules.js` owns the
100 ms tick, one-tick input lifetime after sampling, one recovery tick, and a directed
reverse-steer cancel during that recovery tick. A cancel commits immediately and adds zero
recovery. While locked, the latest direction replaces the pending one. A neutral tick can
consume a pending steer through its expiry tick. A training barrier locks the cart for the
next two ticks. Steering on the crossing tick can succeed. A later direction can only affect
future crossings. For airborne games, publish coyote grace as a tick range from the last
grounded tick and test the last valid tick and the first invalid one.

Each tick samples input, resolves steering, gathers all arrivals against the committed lane,
and resolves one contact. Fatal barriers outrank training barriers, then sparks. Stable wave
IDs break equal-priority ties. A hit ID combines wave, target kind and lane. A wave is eligible
only on its crossing tick. The event batch records steering or cancel, any three-tick advance
warning, then hit and stagger if present. Headless play receives the same rule outcomes.

`game/main.js` subscribes to `step` notifications with `K.on`. Telegraphs light the affected
lanes, hits mark the contact and play distinct cues, and stagger changes the cart pose. Barrier
impact holds the cart render position for 70 ms and nudges the world camera. The crossing clock,
incoming traffic and input keep advancing. Reduced motion keeps static marks. Reset and restore
clear transient cues. A press lights the corresponding `data-ga-feedback` control immediately,
including when the move will wait in the buffer. Keep the HUD outside the camera transform. See
[game feel](../ga-ux-flow/references/game-feel.md) for presentation budgets.

Run `node --test harness/cli/test/action-contract.test.mjs`. Replay timestamped inputs with the shipped
clock at 30, 60 and 144 FPS in both contact enumeration orders. Compare every tick's sampled
input, full snapshot and events. Include late input, buffer expiry, a normal hit, a cancel and
competing contacts. Use browser play to verify the resulting pose, camera and sound cues.
