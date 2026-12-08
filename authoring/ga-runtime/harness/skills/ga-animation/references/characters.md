# Character motion in code

Use H2 `Cast` for actor position, facing, path, state, age and explicit action cues.
`castClip(actor, clips)` chooses an action-specific clip before the generic state clip.
Sample each actor's own `age`. A new `revision` can also restart a cue in the same
state. Advance H2 once each presentation frame. The renderer owns blend history, rig poses
and attachments. The rules own collision, reach, rewards and terminal state.

| Treatment | When to choose it | First proof |
| --- | --- | --- |
| Sprite atlas | Strong hand-drawn silhouettes or a compatible open pack | One idle, one directional walk and one contact action at intended camera scale. |
| Canvas cut-out or bone rig | Repeated manipulation of tools and targets, or small casts sharing limbs | Two contact positions at different heights, one interrupt and one stable foot. |
| 3D renderer rig | Characters turn in depth, pass behind objects, or already ship skinned meshes | One glTF rig with idle, walk and a contact clip, under the actual scene lighting. |

## Atlas production

- **Generated art.** Approve one hero silhouette and one facing. Derive key poses from that
  image. Supply a fixed view, flat background or clean alpha, consistent scale and lighting, and
  mark the hand and ground contacts. Use a grid with equal cells or export trimmed rectangles and
  per-frame pivots from the untrimmed grid. Begin at 6–12 distinct poses per 1 s loop and inspect
  the result at target size. For a 64 px actor, prioritize clear shapes and recover important
  details when downscaling. Flip one proven facing only for symmetric costumes and props.
- **Open pack.** Read the asset's own licence and author terms. Record upstream revision, author,
  licence and credit in the manifest. Verify matching facings, pivots, contact poses and allowed
  recolouring or mirroring. Preserve licence and attribution when copying any file.
- **Packing.** Export transparent PNG or WebP with lossless alpha where contact edges matter.
  Leave 2 px gutters with extruded edges for a filtered atlas. Record the sole pivot and a
  tool socket. Check for frame-to-frame changes in implied foot height, light direction and
  volumes, and trim away transparent padding if it consumes the budget.

`spriteAt` accepts cumulative exposure endpoints, a duration, a loop flag and an optional reduced
frame. Translate to the actor's projected foot before calling `drawSprite`, which draws the
atlas rectangle relative to its pivot. Use a reduced frame with visible contact when the
rules are already resolved.

## Cut-out and IK-lite

Author each segment in parent coordinates with local +x as the default limb direction. Put a
forearm child at `x: upperLength` and draw each segment from its own pivot. Store scalar keys
as ordered `[ms, value, easingIntoKey]` tuples. `poseAt` samples translations, radians and scales.
`drawCutout` composes transforms down the tree. For a dressed silhouette, split the rear arm,
torso and front arm into ordered layers. Put contact marks on the artwork where tool sockets
actually land.

Project the target into actor coordinates, undo the root and parent transforms (including any
mirroring), then subtract the shoulder. Call `twoBone(x, y, upper, lower, bend)` with positive
lengths and a consistent bend sign. Blend the solved angles over the authored pose at reach
and let go after contact. The solver clamps anatomical reach. Keep contact and collision under
the rule engine's authority. `lookAngle` returns a shortest signed bearing clamped to the given
joint limit. A 15–35° glance often suffices. Pair one glance at a prop with one reaction from
someone else when it helps players trace a result through the scene.

Replay the same handoff with two visible workers. Each glTF rig needs its own mixer so the first
can walk while the second finishes an interaction. Select an `AnimationAction` when the H2
state or revision changes. Set positions from `Cast.at`, attach carried objects at bone sockets
and feed mixer time in seconds. Start locomotion blends at 80–120 ms. Interrupt a one-shot during
the replay and stop or reset the old action before handing the worker a new cue.
For reduced motion, sample a stable contact pose or use a designated still, then keep essential
actor relocation and hit targets synchronized. For `phaser`, use the atlas animation driver or
sample a shared elapsed-time clip and set the visible frame. Use the relevant H2 stage adapter
to project head and object anchors and publish the painted cast.

## Check the import and the clip

Record a close pass of idle → travel → contact → return. Superimpose the foot marker across
poses, inspect one clip or blend with no VFX, scrub the contact frames, and repeat after changing
direction mid-action. Check principal and reduced poses with the art stage, portrait bubbles,
camera projection and world hotspots active.
