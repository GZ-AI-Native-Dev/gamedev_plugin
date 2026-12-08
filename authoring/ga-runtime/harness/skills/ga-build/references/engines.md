# Web engines for Game-Anything

## 2D scene template

Choose a rule with a visible consequence before opening the editor. In a dispatch game, the
kernel decides whether a vehicle can leave. The scene renderer paints the gate and positions the vehicle
using that decision. Compare a permitted dispatch and a blocked dispatch through the real DOM
control, then send the same action IDs to the rules runner. Keep the scene responsive in both
cases.

[`scene`](../../../kits/engine-templates/scene/) pins its scene renderer at version 4.2.1 and defaults to Canvas so opening the yard avoids software
WebGL shader compilation and readback stalls. `?renderer=webgl` enables the original GPU camera
pass on compatible browsers, with its Canvas fallback. The browser bundle and licence
ship in `game/vendor/`. The asset manifest records the runtime in `reuse`. Site textures,
the crew kit, and the sound cues are generated
in code. A static server serves the game without a CDN or build step.
[Scene renderer 4.2.1 release](https://github.com/phaserjs/phaser/releases/tag/v4.2.1)

### Draw and input

1. Keep the rules, phases and seeded RNG in the kernel. The scene projects that state into
   procedural ground textures, props, a circuit, and the crew. Tie an action's `at` to a
   visible object, and send DOM input through `K.api.step`. Camera movement spends no turn.
2. Author objects on one ground plane. `layout.js` projects it in isometric or top-down view.
   `world.js` bakes the floor and cuts walls into short sortable pieces. Sort props, machines,
   and crew by the screen Y of their ground contact, with contact shadows on a lower layer.
   Split long occluders at tile boundaries. Position DOM hotspots from the rendered
   `matrixCombined` and the current foot or relay anchor. Convert backing pixels through
   the canvas bounds if you introduce a HiDPI buffer.
   [Pinned camera implementation](https://raw.githubusercontent.com/phaserjs/phaser/v4.2.1/src/cameras/2d/Camera.js)
3. Reset the rules and publish the synchronous Game API in `boot.js`, before CSS, the locale
   table or scene renderer. Load the view asynchronously and reconcile the latest snapshot when it
   starts. Paint the ridge, floor, crew and relays first. Add the prop atlas and optional
   camera pass on the following frame. Reset and restore discard transient cues, and
   `?fast=1` snaps the camera and crew without playing a ceremony. Keep presentation flags
   outside the rule state.
4. Swap material ramps, outline, key direction, phase lighting, bloom, vignette, and the
   five-point RGB lookup curve in `lookdev.js`. The default is neutral. Use `?look=oxide`,
   `?look=midnight`, and `?look=newsprint` to compare replacements. The WebGL camera pass in
   `post.js` grades the composited scene. Canvas uses baked face lighting and shadows
   with a CSS vignette.
   [Custom filter example for the scene renderer](https://phaser.io/oss/examples/v4.1.0/renderer/view/custom-filter)
5. Show phase and terminal changes in the world itself. Commissioning uses a punch-in and a
   stamp, while win and loss change the gate and site light after the effects settle.
   The reduced-motion preference keeps the scene response while removing shake and camera punch.
   `?view=map` checks the same play state in an overhead camera.

### Expanding the vertical slice

The template stages a three-sector relay run with 22 decisions. Carry forward the shared
projection, camera and scene feedback. Write the new game's rules and content independently
of its presentation. The local headless declaration demonstrates task difficulty, disjoint
evaluation seeds, observations derived from visible geometry and a terminal verifier.

| Game | Map and content | Interaction and simulation |
|---|---|---|
| 4X / tactics | Store integer tile IDs, terrain, ownership and occupants separately. For hexes use axial coordinates, a hex distance heuristic, and the same hex-to-world projection for sprites, cursor and path overlays. Stream fixed-size chunks near the camera. Store explored/fog state per faction. | Select by tile or visible unit, then preview legal targets and movement costs. Run A* or a bounded movement flood on the rule grid. Advance turns in a stable unit order. Start with one playable civilization and a complete turn cycle before producing additional factions. |
| City builder | Chunk terrain and parcels independently of the camera. Use separate layers for zoning, roads, structures and optional utility overlays. Store buildings by footprint and stable ID. | Convert pointer coordinates to a snapped footprint. Compute occupancy and adjacency in rules. Recalculate traffic or utilities on dirty graph regions or deterministic ticks. Review one growing district in the first slice before producing the full city. |
| RPG | Store authored collision, navigation and spawn data separate from display tiles. Keep NPC and portal IDs stable across maps. Stream neighboring tiles or load by room through a scene transition. | Route walks across valid grid neighbors, show the sprite traversing those tiles, and anchor dialogue and actions to characters. Reconcile footsteps and animations to movement already resolved by rules. Build a connected quest or combat loop in one region before adding regions. |
| Circuit sandbox | Store grid cells, facing ports, components and connected nets. Keep trace segments and reusable parts in separate layers. Chunk the display while keeping logical net IDs global. | Snap and rotate parts on the grid, show a candidate connection, then let rules resolve compatible ports and recompute affected nets. For larger circuits use dirty-net propagation with stable event ordering and bounded simulation steps. |

Measure performance at the expected visible-unit count under pan, zoom and effects. At 60 fps
the whole frame has about 16.7 ms. Log p95 frame time on target devices and keep a representative
busy-map save to replay. Cull static tiles by visible chunk, reuse an atlas and pool transient
sprites. Update only changed unit poses and dirty map layers. Keep DOM hotspots for currently
actionable targets. At high counts, use a spatial index to select targets and expose their
legal actions in the DOM. Profile before adding an ECS, renderer changes or workers.

For production saves, store a schema version with the kernel snapshot, seed and RNG state,
content IDs, turn or tick, queued decisions and any pending simulation needed to resume.
Persist camera and selection preferences with the view settings. Migrate or reject incompatible
snapshots explicitly. Restore a busy-map save into a fresh page and replay the next few actions,
comparing state hashes. Use a new save-schema version when adding content that changes state
shape or rule interpretation.

## Runtime checks and silent failures

- `ga validate` captures `qa/shots/render-0-start.png`. Open it and a frame of a scripted
  world interaction or ceremony. Record browser errors and renderer type. A ready API or
  non-empty display list can coexist with missing textures or an empty canvas. Scene transitions queue for the next engine step. Wait for the target scene and a rendered frame.
- The scene test holds the scene runtime and the locale response to exercise the rules API before
  presentation. It also launches `?renderer=webgl` in the automation browser with `--use-angle=swiftshader`
  and `--enable-unsafe-swiftshader`, then checks the WebGL context and the canvas pixels
  after `#stage[data-detail="full"]` reports the finished frame.
- Verify a Canvas launch and real input as well. `data-renderer` on the stage identifies
  the active renderer. Cap the backing resolution for expensive scenes and profile
  presentation on the target device before growing the map or adding filters.
- Queue textures in preload, check the actual texture key and watch for 404s. A missing-texture
  placeholder can look like valid graybox art. Resume audio on the first player gesture and
  verify it separately because a screenshot cannot catch a suspended audio context.
- Keep event handlers on stable DOM parents. Remove document and registry listeners when
  scenes can restart. Clamp large visual delta-time jumps after a background tab resumes.
  Keep elapsed wall time out of deterministic rules.
