# Real-time 3D with the Game API

```sh
node harness/cli/ga.mjs init games/my-arena --engine 3d --id my-arena --title "My Arena"
node harness/cli/ga.mjs serve games/my-arena
node harness/cli/ga.mjs validate games/my-arena
node harness/cli/ga.mjs playtest games/my-arena
```

Relay 09 is a graybox third-person vertical slice. It serves the pinned 3D renderer r187
WebGL2 modules and project licence locally. 3D renderer handles cameras, lights and meshes,
with a small dependency surface for a static package. Arena collision, timing and bot
behavior live in plain JavaScript. [3D renderer r187](https://github.com/mrdoob/three.js/releases/tag/r187)

## Keep the clocks separate

- `rules.js` owns collision, enemy behavior, resources, objectives, and endings. One
  legal command advances one 125 ms tick through the unchanged `ga-kernel.js`. The
  opening exposes three commands plus Wait. The later beats unlock the turning and
  strafing commands and offer Pulse when a charged player reaches its range.
- `main.js` quantizes keyboard, touch and pointer-lock input into those same ids. A tap
  takes the next tick, then buffered mouse yaw and held controls take turns according
  to the input priority. A frame accumulator catches up at most three ticks per frame
  and clears on a visibility change. Raising the simulation rate requires retuning
  movement per tick, command resolution, combat windows and agent search cost.
- `scene.js` receives current and previous poses. Interpolate the actors and camera
  along the shortest yaw arc. Show legality cues such as the shield opening on the
  authoritative tick. Mesh poses, idle motion and ceremony timers stay outside
  snapshots. Snap the view on reset and restore.
- In `?fast=1`, and when the harness injects its driver, there is no automatic tick.
  Controls still invoke `step` explicitly. Capture a frame after advancing a known
  number of ticks. Keep `phase()` aligned with `design/levels.json` and tag actual
  rule applications in `actionTags()`. The player sees shield plates, a dashed range
  ring, hit markers and a lifting relay mast. The knowledge check reads the tags.

## Adapt the slice to the genre

| Genre | Camera and actions | Rules and opponents |
| --- | --- | --- |
| FPS | Attach the camera to the eye pose. Add bounded yaw and pitch as legal commands. Map pointer deltas to those commands and keep the pad and keyboard equivalents. | Give gates, bots and targets simple collision volumes. Resolve sight and hits with the same authoritative collision data. Start with authored patrol links and explicit aim, telegraph, cooldown and reposition states. |
| Third-person action | Follow outside the avatar and shorten the camera boom near walls. Keep camera occlusion queries in the view. Add distinct telegraphs and silhouette changes for movement, impacts and cancels. | Use fixed tick windows for commitment, cooldown and recovery. Use simple sweeps for movement and define a stable update order when several actors enter the same space. |
| MOBA-style arena | Use an elevated chase or orthographic view with readable lane, objective and unit silhouettes. Turn world clicks into discrete actions such as move to a nearby node, focus a legal target or use an ability. | Advance minion waves and objectives on tick counters. Build deterministic lane graphs and threat checks. Keep team, cooldown, target and spawn data in snapshots. Give bots lane, contest and retreat states with fixed tie breaks. |

Relay 09 uses an X/Z arena plane, clamped bounds, axis-separated movement, simple
cover boxes and planar ray tests. Keep collision and navigation data alongside the
level's authored layout so rendered cover and blockers agree. Add a deterministic
spatial grid when brute force becomes expensive. For longer routes, start with
waypoint or lane graphs and a bounded A* search with a stable tie break. Escalate to a
baked navmesh for free roaming with many obstacles. Version baked data with the map,
and keep target selection and partial paths reproducible through restoration.

Drive bots from rules. Advance stable unit ids in a documented order, or collect
intents before resolving simultaneous effects. Use the seeded RNG only for decisions
that call for variation. The harness agents use the public API and `progress()`
for evaluation, so give progress a measurable relationship to the actual objective.
Avoid references to render meshes, physics timers or frame callbacks in tool-facing
state. A different runtime's floating-point behavior deserves its own replay checks
before promising cross-platform lockstep.

## Performance tiers and traps

| Tier | Rendering budget |
| --- | --- |
| CI / software WebGL | Use a 1× viewport, primitives, reused geometries and materials, and no shadow maps or postprocessing. Check scene pixels and replay hashes independently. |
| Mobile | Cap DPR around 1–1.5 as a starting point. Use instancing for repeated props, conservative visibility distances and few blended effects. Measure frame times on a device. |
| Desktop | Profile before adding shadow maps, skinned meshes or passes. Fit any directional shadow camera to the active play area and dispose replaced level resources. |

Keep the rules tick and action legality identical across graphics tiers. The template
batches static boxes and range markings with instancing and shades the scene with a
diffuse key and fill. CI may render with SwiftShader, llvmpipe, or another fallback. Log the actual canvas
`RENDERER` or `UNMASKED_RENDERER_WEBGL` and confirm a screenshot has meaningful pixels
after `window.__GA__` is ready. A healthy software frame verifies compatibility.
Use hardware runs for GPU budgets. Test context recovery by losing and restoring the
context and shooting again. Direct pixel reads can be empty once the WebGL drawing
buffer has been presented. A canvas screenshot avoids relying on buffer preservation.
If a resize stretches the scene, check the backing buffer, camera aspect and
`updateProjectionMatrix()`. A black scene can come from a misplaced camera, missing
lights or a failed module request. Start with a known unlit primitive to narrow it
down. Color textures imported by hand need an explicit sRGB color space. When adding
glTF actors, initialise shared loaders and clone skinned rigs with `SkeletonUtils`
before assigning animation mixers. Serve modules and any loader decoders from the
package and keep them aligned with its pinned release.
