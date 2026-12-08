# Effects placed in the world

For every consequential action, take a frame with the world object before and after its rule
changes. If a gate latch closes, the closed latch carries the state and a brief tremor can mark
contact. Record the socket, impact frame, visible radius, cap and palette. Replay with effects
reduced. The latch still needs to tell a player whether the route is open.

| Recipe | Normal motion | Reduced variant |
| --- | --- | --- |
| Particles | Use `Particles.emit` at the position of contact. Begin with 0–4 for a light action, 6–12 for a normal impact or 20–40 spread across a major event. Hold a distinct silhouette at impact. | Keep an anchored fleck, notch or contact shape. |
| Trail | Add one stamp per 6–12 rendered px of travel with a 120–180 ms life. Cap stamps per tick after hitches. Use a short polyline or instanced strip for a continuous wake. | Show the final contact dot or a static path when direction matters. |
| Impact | Place a 1–3 frame pose change on the receiver. Spread 6–12 chips outward and give the struck material its own direction and palette. Reserve world hit-stop and shake for consequential beats. | Switch to the struck pose or dent at the same contact and keep it readable. |
| Shockwave | Expand a single 2 px ring from 6 to roughly 42 px over 180–300 ms using ease-out. Project it as a ground ellipse in a diorama. Mask it behind foreground props. | A fixed outlined footprint or an impact disc. |
| Water | Use a narrow upward fan with gravity plus one surface ellipse. Keep a changed shoreline or wet edge when the mechanics raise the water level. | Snap the waterline, keep bands and contact outline still. |
| Fire | A real flame stays attached to its fuel or draft path. Layer one low-frequency core change with 2–4 rising embers per tick at 6–10 ticks/s. Pool and cap by scene. | Fixed flame silhouette and visible char or heat footprint. |
| Magic | Charge the prop silhouette, give the geometry of the result a clear local edge, then let 10–16 fragments fall away over 250–480 ms. Give failure its own shape. | Render the final symbol aligned with the affected object. |
| UI flourish | Use 80–150 ms for a pressed bead or inlaid gauge notch. Show signed changes immediately and ease a gauge value over 300–600 ms when legible. Keep the hit region stationary. | Update the value and marker immediately. Preserve focus and the visible alternative to colour. |

Use an explicit origin and deterministic cosmetic seeds for captures, with the rules RNG
separate. Advance particles in seconds. Advance the tween keys and H2 actor in milliseconds.
A wave or trail should clear across scene reset and camera change. Budget for several
overlapping cues, and keep important warnings and silhouettes unobscured. Keep low-area colour
changes, motion limits and photosensitivity constraints from the house rules. [Game feel](../../ga-ux-flow/references/game-feel.md)

The supplied particle emitter uses a bounded pool and skips emission at capacity. Smaller
scenes can draw direct Canvas shapes. For a large 3D renderer or `phaser` scene, reuse engine batches,
common atlases or instanced meshes, and keep texture writes and translucent fill under the
measured budget. Choose a baseline before adding additional layers.
