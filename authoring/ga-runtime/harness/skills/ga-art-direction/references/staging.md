# Stage an action before drawing the final art

In the graybox, draw the focal actor, live object and support in three flat colors.
Mark the face, hand or tool, contact point and destination with temporary outlines.
Run the action at playing speed. The outlines should keep the same relationship
to the painted objects at desktop, the declared portrait size, 320 × 568 and
landscape if shipped. Test the longest English and Chinese labels during the same
decision.

## Separate the actor, object and copy

1. Project the body, face and tool or target with the camera that draws them. Pad
   that envelope by one UI spacing unit. During an important move reserve the
   swept area from wind-up through impact and settle, including any camera move.
2. Place the speech plate into candidate positions beside the speaker. Reject
   positions that intersect the swept area or another live target. Use a short tail
   or leader line, and keep the touch target projected from the actual object.
   If every position is crowded, shorten the bark or delay secondary speech
   until contact. Keep the focal actor and live option visible.
3. Reserve HUD and action rails in the camera framing before fitting the actors.
   Keep the renderer and DOM in the same layout snapshot when a rail wraps or
   changes height. Keep the scene's full-bleed composition.

## Keep the contact and give the action a beginning and an end

Author a support point for each grounded pose. Trim sprite frames around a fixed
pivot that sits on the foot, then derive each cel's drawing offset from that pivot.
A mesh uses a root at the floor and a planted joint on the walkable surface. Draw
the support and foot through the same transform. If a deck or platform moves,
parent the planted root to it until the release pose. A shadow helps read depth
and should follow the support surface. Scrub actual contacts before tuning shadows.

Keep the root separate from frame offsets and immutable across a pose swap.
Move characters on a path over time. Preserve the old position until the next
shot of an authored cut. Verify that the new shot re-establishes the actor, object
and location. Within a shot, move the camera and project the actor and support
together. Run the same sequence while the viewport, language and HUD change.

On input, show the responsible actor initiate a readable cue near the object.
Play anticipation, physical contact and recovery on one presentation timeline.
Reveal the result at physical contact and surface the compact summary after
the cast and object have had time to register. A slow heavy swing can start
promptly. Its contact can land later. Schedule secondary dialogue and reward
effects outside the focal envelope. With reduced motion, use a stable changed
pose or object state to preserve the same cause and result.

## Fit the catalogue style

| Matrix family | Coding-first staging at play size |
|---|---|
| 1 · Watercolor ink | Fix the boot or boat-seat pivot beneath the brush mask. Put speech over quiet wash, and keep fish entry and landing silhouettes free of congratulations. Animate reeds or a line under tension while the brush holds. |
| 2 · Tilt-shift low poly | Project people and the live machine before placing permits. Sample ground under each planted leg, use local contact shadows, and keep the evacuation shot's travel on connected ground. |
| 3 · Paper-cut tabletop | Use the base of each standing token as its pivot. Put orders in map margins or reveal them after the token clears the route. Slide the base along the board, then let folded paper rock or snap at contact. |
| 4 · Pop comic | Put balloons in negative space or a gutter with the tail pointing to the speaker. Keep the floor anchor when panels resize within a shot. Use a new shot for a planned panel cut and stage the touch or transfer in a readable cel. |
| 5 · 16-bit pixel | Store a per-cel offset from one integer foot pivot. Snap the camera and actors on the same pixel grid. Keep the envoy's head, hand and item free of word slots and anchor any animated glyph to its source. |
| 6 · Neon vector | Give the probe tip, socket and signal leg priority over console and portrait plates. Project the crew and workbench from the same responsive scene. Start with a hand motion or local trace before current reaches its destination. |
| 7 · Cel-shaded 3D | Reserve the actor and contact silhouette in the chase camera. Test a camera ray for model occlusion and move or fade a near occluder before the lock. Render the shutter meeting the stop before the result caption. |
| 8 · Clay stop motion | Hold cels at the authored cadence, with a planted pivot at each exchange. Use a separate focus zone for badges. Plan the handoff contact cel and keep a result plate away from the cast during settle. |
| 9 · 1-bit dither | Stabilize screen composition by anchoring stipple to the world. An archival tableau may hold still. Give live page, stamp and speaker distinct places and let camera travel, page turn or a witness move carry the active beat. |
| 10 · ASCII terminal | Allocate separate cells for the active icon, operand and label. Preserve the pivot cell through glyph substitutions and show a local symbol change before any global character burst. |
| 11 · Isometric voxel | Reserve projected pipe mouths, transfer joints and vehicle bases. Use shared integer cells for geometry and contact, then interpolate travel across cells and mark the actual junction when flow changes. |
| 12 · Animated blueprint | Anchor structures to the same joints used by the deformation pass. Put dimensions outside the moving span with leaders. Show load transfer at the joint before the result overlay. |
| 13 · Art Deco print | Put queue feet and counter hardware on a shared floor grid. Restrict print misregistration effects to layers that leave the contact visible. Use the teller's hand and a moving counter object before the tally. |
| 14 · Bright-field stain | Treat membrane contact or a substrate attachment as the planted point. Keep markers outside the contact edge. Start with a local change of outline before a bigger diffusion or engulfing effect. |
| 15 · Atmospheric silhouettes | Place footprints relative to the local contour, and keep rain veils behind the priorities. Use silhouette changes at the active tool, followed by a localized environmental response. |
| 16 · Kinetic typography | Reserve the cue lane and current hit cell. Keep the glyph baseline during swaps and pin hits to that cell. Time the visible onset to the player's action independently of the song's decoration. |

## Live art gate

Run `npx ga art-check <dir> --only art --json`. Under `suites.art.details.live.details.staging`,
each case names the locale, viewport, seed, action path and worst measured frame. Run it
before requesting independent review.

Declare `ga.json.art.staging.cases` from the acts planned above. Choose the seed and
normal action prefix that brings each defect or distinct action to the screen. Use the
ID of the actor who must acknowledge that action, matching the visible cast ID used by
`__GA_LIFE__`. Include the final actions that trigger success and failure. Add cases for
defects discovered in live play.

```json
{
  "art": {
    "staging": {
      "cases": [
        { "id": "fit-under-load", "seed": 1001, "prefix": ["open-panel"], "action": "fit", "actor": "technician" }
      ]
    }
  }
}
```

Publish `window.__GA_ART_STAGE__()` from the same frame that paints the subjects. Its
`scene` is the current shot, and its `subjects` contain the visible cast and live
target or tool. Omit off-camera actors. `bounds`, `face`, `contact.point` and
`contact.surface` are viewport CSS-pixel coordinates including the stage's offset.
`layer` is the actual paint element, such as the world canvas or an actor DOM node.
Use a stable world-space `root` and nominal actor `height` in the same units even as
the camera pans, scales or swaps a pose. A `contact` value can be `null` in genuine
flight; publish the actual foot and projected support on planted poses. For an abstract
actor use its working pivot and support. Change `scene` only for an authored hard cut.

```js
window.__GA_ART_STAGE__ = () => ({
  scene: paintedSceneId,
  subjects: [
    {
      id: 'technician',
      kind: 'actor',
      layer: worldCanvas,
      bounds: bodyRectangle,
      face: faceRectangle,
      root: worldRoot,
      height: actorHeightInWorldUnits,
      contact: { point: projectedFoot, surface: projectedBench },
    },
    { id: 'socket', kind: 'target', layer: worldCanvas, bounds: socketRectangle },
  ],
});
```

- **A15** probes rectangles on a 5 × 5 grid in the initial decision and through
  700 ms after the pointer arrives. It flags UI covering at least half of a face,
  30% of the body or 35% of a target. The hit stack distinguishes foreground plates
  from layers behind the actor. Use existing HUD, speech and action tags for UI
  and `data-ga-art-occluder` for painted DOM plates whose content cannot be inferred.
  A large backdrop can paint below every actor. Canvas-internal overlaps, glyph
  silhouettes, translucent in-world occluders and unreadable colour still need visual review.
- **A16** checks contact against the larger of 2 CSS px and 5% of the actor's
  projected height. It flags a root step larger than the greater of 0.35 actor heights
  and a rate of 8 actor heights per second at the observed frame interval. It needs
  a planted pre-input sample and consecutive frames within one shot. Inspect sliding
  feet, support clipping and rigid held poses on the clip.
- **A17** requires a visible action-tagged pose revision within 300 ms of the real
  browser pointer event. Reuse the painted cast witness. A blocked actor, a HUD toast
  or ambient weather movement cannot satisfy it. An overloaded frame gap can make the
  timing sample unavailable. The gate measures acknowledgement, while review judges the
  order and weight of impact, sound and recovery.
- Legacy packages can surface estimated face coverage and reaction timing from
  `__GA_LIFE__`; A16 requires the painted contact and root witness. Missing evidence
  stays pending in the art suite. Check the regular A8 and `anim` reports for idle and
  action motion as well.
