# Life kit

The kit animates a cast in a world that already has rules. Copy `cast.js`, `stage.js` and a
renderer adapter into `game/life/`. `phaser` and 3D renderer templates ship local copies so
a folder created with `ga init` can run standalone. Update the canonical kit, run
`node harness/skills/ga-build/kit/life/sync.mjs`, then run the same command with `--check`.

## Cast and dialogue

- Create a `Cast` with stable actor IDs, `role` (`player` or `npc`), `at` and `speed`.
  Supply a route function for your scene's walkable ground. `send` dispatches an actor to a
  world coordinate with an optional named object and arrival pose. `place` follows a
  rule-owned position such as the 3D runner. Both use ground coordinates `[u, v]`.
- On accepted actions map public state or rule events to `cue(id, pose, { action, look })`.
  Poses are idle, walk, work, react, celebrate and fail. `look` takes an actor ID or a
  ground coordinate. Render the actual facing and pose, including a visible rest pose
  and a short, proportionate response. `advance(deltaMs)` follows the view clock.
- Use `Dialogue.say([{ speaker, to, key, vars, duration }])` for a bark or a short exchange.
  Stable keys feed the same locale loader as the rest of the game. Use a speaker and
  recipient, then reverse them for the second line of a conversation. Keep full
  localized lines at their normal reading pace. Choose contextual barks on meaningful
  outcomes and use `{ replace: true }` for a direct interaction or important interruption.
- `makeBubble` uses a host-styled element with a portrait canvas, a `[data-ga-life-line]`
  text node and a skip button. Give the bubble `aria-live="polite"`, hide it before
  first paint and style a tail using `--tail`. Pass the actor head projected into the
  current stage and the portrait painter for that character. Set vertical safe areas
  for bars and controls. Check both locales and responsive sizes.
- Call `cast.reset()` and `dialogue.clear()` on episode resets and restores, then reconcile
  visual positions from the snapshot. Use the same rules API for input and headless play.
  The presentation can shorten or skip motion and dialogue in fast mode.

## Staging

- `diorama` projects an elevated oblique floor and returns the ground depth for sorting.
  Put sprites at their feet and sort by that contact point. Use raised props, distinct
  foreground and background silhouettes, and consistent contact shadows. In `phaser`,
  run `phaserStage` after camera render so speech follows panning, zooming and shake.
- In 3D renderer, `orthographicDiorama` sets an elevated, angled camera and adapts its frustum
  to the viewport. Keep a perspective camera where the activity needs it. `lightDiorama`
  adds hemisphere fill and a directional key; for shadow maps set `shadows: true`,
  enable `renderer.shadowMap.enabled`, and mark the appropriate meshes as casters and
  receivers. The 3D template uses ground contact shapes. `threeStage` projects speech
  and can reject blocked actors using the supplied static cover meshes.
- Give the cast a place to work and enough room to share the frame with the target.
  Stage an important success or failure together with the faces, bodies and props
  that convey it.

## Gate witness

After paint, call `witness.publish(actors, depth)` and expose only its `read` function as
`window.__GA_LIFE__`. Use the adapter's `actor` output or `actorFrame` for a game-specific
renderer. Coordinates are CSS pixels relative to the visible `[data-ga-world]` region.

- Every returned actor is an actual visible renderer object. The projected head, pixel
  height, role, pose, pose revision and action ID describe that frame. The revision advances
  when a new pose takes effect or an action visibly restarts one.
- Depth comes from the same projection as the drawing. Provide a mode and four projected
  points from `depthBasis`: origin, one ground unit across, one ground unit away and one
  elevation unit up. Choose units large enough to measure at actual play scale.
- The bubble contributes a witnessed line only while it is visible and anchored to its
  speaker, with a portrait. Keep its bottom edge within 24 CSS pixels vertically of the
  projected head and its tail within 14 CSS pixels horizontally. On crowded screens,
  temporarily hide or move other UI so it leaves the speaker and bubble visible.
  The gate measures speakers, barks and reciprocal NPC exchanges
  directly from displayed dialogue. Skipped, queued and offscreen lines earn no credit.
- The gate replays one seeded informed trajectory at normal speed. It observes the opening
  and up to 12 actions, including later beats, and checks for a visible response within
  300 ms for each sampled action. It also requires at least two concurrent actors, an
  observed state change, a bark, two speakers, an NPC exchange and measurable world depth.
  For games with a live clock, let the injected evaluator drive rule ticks while the
  view continues at normal speed, as the 3D template does. The art review judges acting,
  visual quality and staging from play and recordings.
