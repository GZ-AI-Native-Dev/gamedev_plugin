---
name: ga-camera-feel
description: Tune playable framing, follow, occlusion and event feedback in Game-Anything. Use when the target goes off-screen, the view jitters, or an action lands without a readable consequence. Not for redesigning the art style, movement physics or remapping controls.
---

# Camera and game feel

Start with the core verb at the actual play size. In a workshop crane game the view must hold the hook,
the receiving shelf and the gap to cross. The camera can follow the hook between shelves, then settle
enough to read the latch and its consequence. Put the test framing in the art bible, using the
[opening and staging procedure](../ga-art-direction/SKILL.md#0-the-playable-scene).

## 1. Frame the decision

Draw a safe rectangle in CSS pixels for each supported aspect ratio after reserving visible HUD, captions
and thumb controls. List the subjects that must fit together at the opening, a crowded decision, contact
and the result. If a subject must leave the frame, use a steady edge cue or a player-controlled reveal.
Check the same moments in both locales. Give fixed framing a trial first when all useful information fits.

For a following view, author a neutral area, a lead in the direction of useful information, limits, and
an explicit cut on reset or teleport. A first pass for continuous side-view movement can reserve a
central 20% of the viewport as the neutral area and lead by up to 10% of its width. Use elapsed seconds
to smooth and measure screen-space lag after a reversal, at low and high frame rates. As a diagnostic,
drive the same 2-second movement at 30, 60 and 120 draws per second. Compare the subject's screen
position at 0.5, 1 and 2 seconds and mark any moment it leaves the safe rectangle. At map limits,
account for viewport extent at the current zoom.

For a 3D following view, test the target-to-eye path against opaque geometry. Establish a minimum
distance and safe near plane, move the eye in promptly on obstruction, and ease it back when clear.
Run into a wall, turn in a corner and go past a doorway twice. Verify the player can still aim or touch
the relevant object. Start with the [existing 3D camera kit](../ga-build/kit/three/README.md) where it
fits. Project hit targets, nameplates and bubbles from the current drawn camera and pose. View changes
may move the display coordinates. Camera-dependent inputs still submit a stable world action.

## 2. Give the core verb a visible answer

Wire feedback to accepted action and committed outcome events. Measure from normal input to the first
visible acknowledgement. Use the harness's 100 ms design target, then check the same event at its
contact and settled frames. Keep the cause and changed object visible through all three.

| Moment | First pass to try in the crane scene |
| --- | --- |
| Accepted input | Hook outline tightens on the next draw and the requested motion begins |
| Routine contact | Pin and socket meet, one brief local mark appears and the shelf load updates |
| Decisive contact | Hold the contact pose briefly, keep the shelf load legible and play one distinct sound |
| Failed contact | Show the hook pass the socket with a steady gap cue and leave the next attempt available |

For effect timings and reduced alternatives, use the [existing feel budgets](../ga-ux-flow/references/game-feel.md).
Start with two channels and look for the smallest cue that identifies the result. Keep hit-stop on the
presentation track and keep the simulation and input live. Reserve shake for consequential events.
Keep HUD anchors steady. Play two impacts in quick succession and verify input is retained, effects
settle, and rest position is exact. In reduced motion, use a steady contact mark and stable framing,
with the same actionable information and outcomes.

## Checks

```sh
ga validate "$game" --only render,world,anim,feel,notext
ga record "$game" --serial --trusted-input
```

Set `game` to the package directory. Use `--only env` as well if a camera-relative action changes the
shared input path. The browser diagnostics sample visual feedback and latency. The `feel` latency probe
uses clickable `data-ga-action` targets. For other controls, measure from input timestamp to the first
frame with a visible acknowledgement during normal play. Measure the selected camera route, including
the corner and reversal, and play once with reduced motion and sound off. Record acknowledgement time,
camera mode, viewport, locale, clipping or occlusion and a replay or clip timestamp. Give the visual
reviewer the four bilingual opening views, the decisive mid-play frame and the result frame from this
build. Use a normal-speed clip for motion that a still cannot show.
