---
name: ga-physics-tuning
description: Tune deterministic movement, forces, contacts and sensors in a Game-Anything game. Use for tunneling, jitter, slopes, friction, braking, jumps and fixed-tick browser/headless parity. Not for camera smoothing, input binding or decorative effects.
---

# Physics tuning

Begin with a repeatable maneuver and an observable target. A loaded workshop cart should stop before
the turn if the player brakes at the first marker. A light cart can brake later but
can only carry one crate. Show the difference in the world. Pick physical parameters and units that
preserve the deciding domain rules. For a stylized controller record the approximation and the cases
it must reproduce.

## 1. Set up an instrumented lane

Build one short lane or test room with a stopping line, the thinnest solid obstacle, a corner and the
steepest supported slope. Add a flat resting surface and a sensor at a known boundary. Use the actual
game controller and colliders. Record the maneuver as tick-stamped actions for the empty and loaded
body, plus a collision trace with sequence, IDs, speed and normal at contact.

| Quantity | How to measure |
| --- | --- |
| Acceleration and brake distance | Time to reach the target speed and distance from brake input to rest |
| Jump, if applicable | Ticks to apex, horizontal travel, landing tick and carry velocity |
| Surface and wall contacts | First contact tick, post-contact speed, penetration and settled drift |
| Sensors and moving supports | Enter/exit count, relative position and final carry or release |

Write units in the tuning data. For constant deceleration, `speed² / (2 × deceleration)` is a useful
stopping distance estimate. Include input-to-tick delay and compare the measured discrete result. At
6 world units/s and 12 units/s² the estimate is 1.5 units from the braking point. The marker must
account for the worst declared speed, load and surface the maneuver is meant to support.

## 2. Put outcome physics on the shared clock

Use a fixed simulation tick set by the shared rules. The [clocked environment contract](../../kits/schemas/game-api.md#browser-replay-and-environment-v2)
defines `env.clock.tickHz`, `advanceTicks` and `inputAtTick`. A first trial can use 60 Hz for contact-rich play.
At that rate a body moving 12 units/s travels 0.20 units in one tick. A thin wall near that scale
deserves a swept contact test at maximum relative speed. Use swept collision for solid or sensor
interactions that can cross between ticks, or prove a bounded substep scheme against the thinnest
relevant features and highest relative speeds. Keep the rendering clock for interpolation.

Gather candidates from the same state, resolve coincident events with an explicit tie rule and give
contacts stable IDs so one collision cannot score twice. Keep units, rounding and update order
consistent in both runtimes. Include velocities, persistent contacts or cooldowns that affect the
next step in the snapshot. Use presentation-only engine physics for props that cannot decide play if
the browser and headless runtime cannot reproduce the same solver. Drive gameplay contacts with shared
rules, including results that change a score, legal move, clock or route.

## 3. Change one cause at a time

1. Replay a corner at minimum, typical and maximum speed. Include two contacts in a single tick,
   reverse candidate enumeration, and compare the next state and event sequence.
2. Test one point just below, at and above each important slope, sensor or velocity boundary.
   Leave a resting stack or body for 300 ticks and measure drift and unsolicited events. Plotting or
   logging the body pose separately from the camera helps diagnose which part jitters.
3. Replay the same input ticks and seed with 30, 60 and 120 render updates per second and a dropped
   frame. Compare the outcome trace at equivalent ticks. Restore one tick before contact and replay
   through it. Verify contact count, state hash, reward and terminal status.
4. Have someone perform the maneuver with native controls. Ask where they expected to stop or land.
   Tune the visible cue or the allowed authored controller parameter according to what the replay shows.

```sh
ga validate "$game" --only input,determinism,restart,env
ga record "$game" --serial --trusted-input
```

Set `game` to the package directory. Use an input witness for a real timed maneuver where relevant.
The environment check compares shipped browser and headless traces. Keep the lane's high-speed
collision and simultaneous contact cases as targeted package tests. For rendering changes, provide
the visual reviewer the normal opening views, the contact frame and the result.
