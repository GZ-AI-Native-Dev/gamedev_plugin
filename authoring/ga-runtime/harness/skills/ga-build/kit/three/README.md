# 3D renderer room kit

[Relay 09](../../../../kits/engine-templates/3d/RUN.md) is the runnable example. It starts in a walkable relay
workshop with a shoulder camera. Press **C** or use the camera button to switch to a
roofless orthographic diorama, then a true isometric view. The two scene presentations
share the same floor, cast, door, device and action IDs. Start directly in the cutaway
with `?camera=diorama`, or use `?camera=isometric`.

In the template, fire a bolt at the scout, discharge a pulse at the relay keeper when its
core is exposed, or toggle the service hatch from either side. Each legal action is
clickable on its object when the camera has a clear view and remains available on the
pad or keyboard otherwise. The left-hand ramp reaches a raised inspection deck. The tall
baffle beside the centre lane tests the shoulder camera when you move around it.

| File | Contract |
| --- | --- |
| `room-rules.js` | Pure classic script. `Room3D.move(body, dx, dz, options)` returns a new `{x,y,z}` from fixed substeps, slope height, walls and the current door mask. `floor(x,z)` is shared with rendering. `patrol(tick)` provides a deterministic NPC path. |
| `character.js` | `makeCharacter(THREE, palette)` creates a rig with a ground-contact root and measured height. `draw(pose, actor, frame)` consumes a rule-owned pose and a life-kit Cast actor. The limbs blend between that actor's walk, work, react, fail and celebration. |
| `camera.js` | `makeCameraRig(THREE, preset)` returns a camera updated from the interpolated controller pose in seconds. It retracts a padded shoulder boom at the first obstacle, eases back out, and blends the view transform and projection between presets. `occludes` tests the actual projected sight line. |
| `workshop.js` | `makeWorkshop(THREE, scene, layout)` creates the ramp, service hatch, internal baffle and enclosing shell from the layout. The view owns door motion and material fade. Door legality and physical collision come from rules. |

Use an unambiguous action ID per object and keep its DOM target and keyboard/touch mapping
connected to the kernel. Interpolate poses in the view, then update the camera, test cover,
render and publish the life witness in that order. On reset or restore, snap the camera and
rigs to the restored state. Renderer clocks, camera mode, effects and wall opacity are
presentation settings.

To sync the standalone template, run `node harness/skills/ga-build/kit/three/sync.mjs`. Use
`--check` to compare the JS copies and the concatenated classic rules with their sources.
To apply the kit in a new game, copy the three ES modules to `game/three/`, vendor your
engine and bundle `room-rules.js` before the game's classic rules. Node and the browser
then use the same rules file. The procedural models are original and need no external
character assets. Keep the bundled 3D renderer and its existing licence notice in the package.

Use `?quality=low` for 0.75× backing resolution without MSAA. With `?inspect=1`, the
test can read the last painted camera and draw timing through `window.__GA_THREE__()`.
Run `node --test harness/cli/test/three-kit.test.mjs` for collision, transitions and browser/Node
replay. Set `GA_THREE_EVIDENCE_DIR` to also record frames and 45 low-tier frame intervals.

## Rigged traveler kit

Open [Lantern Hall and Pine Ridge](../../../../kits/engine-templates/3d/RUN.md#travelers-lantern) for two
small courses with the same runner. The hall has 20 cm stairs and an opaque screen. The
ridge has a continuous 32% grade, a 1.35 m gap and a low rise after landing. Reach the
lantern to finish. Walking off the ridge ends the run.

| Module | Use |
| --- | --- |
| `controller.js` | `startBody(world)` and `advanceBody(world, body, command)` return serializable snapshots. Call once per `TICK` at 60 Hz. Commands have signed `x`/forward `z`, relative `yaw` and `pitch` in radians, plus `run` and `jump` flags. Walk and run are 1.65 and 4.25 m/s. Tap for a short hop or hold for full height. |
| `course-layouts.js` | Two example worlds and simple terminal rules. A world declares spawn, walkable rectangles with centre height and optional `grade: dy/dz`, and solid boxes with optional base elevation. The highest surface wins where footprints overlap. Terrain underneath its top plane is solid. |
| `camera.js` | Pass `{ orbit: true }` as the third argument to `makeCameraRig`. Forward the body's yaw, pitch and interpolated position, and pass the scene's wall boxes. Give `terrainHit` a closure over `terrainEntry` for slope and terrace clipping. The boom retracts at contact and eases out when clear. |
| `rig.js` | Load an in-place GLB via `GLTFLoader`, then call `makeSkinnedTraveler(THREE, gltf, world, binding)`. The default character binding maps the exact native clips and the six leg joints. The mixer samples walk/run at a shared distance-driven phase. Each stance foot locks onto a world point, so the same solve can plant one boot on each tread or tilt a sole onto a ramp. |
| `input.js` | Call `bindTravelerInput` with the view, stick, thumb, jump and run elements. Read one command per tick. Both relative mouse/touch drag and keyboard/joystick movement feed that same command. Dispose when leaving an embedded scene. |

Call `draw(body, { time, snap, won })` with a render sample. Snap visual state on reset
or teleport. Use a fixed clip clock for ambient motion when reduced motion is requested.
Keep camera smoothing, foot placement, animated shadows and render interpolation outside
the headless body snapshot. This terrain representation covers authored stairs, planes,
gaps and axis-aligned boxes. It has no stacked platforms, moving colliders or mesh slopes.

Copy the four modules and the orbit camera from this kit. The template's library
and CC0 model licences and exact source revisions are listed in
[`game/assets/manifest.json`](../../../../kits/engine-templates/3d/game/assets/manifest.json).
Use the measured joint names, scale and sole clearance of any replacement rig. To rebuild
the demo GLB, pass the pinned upstream Knight file to
`node harness/kits/engine-templates/3d/tools/build-traveler.mjs ORIGINAL_KNIGHT.glb`.

```sh
node harness/skills/ga-build/kit/three/sync.mjs --check
node --test --test-concurrency=1 harness/cli/test/three-kit*.test.mjs
GA_TRAVELER_EVIDENCE="$PWD/.ga-tmp/traveler-visual" node --test harness/cli/test/three-kit-traveler.test.mjs
```
