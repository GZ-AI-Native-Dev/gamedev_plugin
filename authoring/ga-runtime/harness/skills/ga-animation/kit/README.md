# Animation kit

Copy the JavaScript modules you use into `game/animation/` alongside the H2 kit in `game/life/`.
The H2 renderer adapter owns projection. The modules use browser ES modules. The skeletal
controller receives the project's own 3D renderer instance.

| Module | Use |
| --- | --- |
| `motion.js` | Easing and scalar tween keys, plus a system motion preference listener. |
| `character.js` | Elapsed-time sprite frames, articulated Canvas poses, look-at, two-bone IK and H2 clip selection. |
| `particles.js` | Bounded Canvas particle pool and five starting burst palettes. |
| `timeline.js` | Continuous stage tracks, discrete contact cues and idempotent completion or skip. |
| `feel.js` | Smooth, pixel, clay and paper timing. Samples anticipation, contact, hit-stop, squash, recovery and number pops. |
| `actors.js` | State-based native glTF, sprite and articulated parts players. |
| `camera.js` | Framing, frame-rate independent follow, damped shake and temporary close framing. |
| `ui.js` | Style-matched panel, press, toast and result motion with an immediate reduced-motion path. |

On an accepted action, commit the rules, then use its visible event and object ID to stage
the result. Send the world prop's floor position to H2 `cast.cue` as the look target.
Advance H2 and the timeline with the same presentation delta in ms. Step the particle pool
in seconds. Paint in depth order, then publish the H2 witness from the painted anchors.
Use the world coordinate projected by H2 for contact positions, the hotspot and speech.

```js
const clips = {
  states: { idle: idleClip, work: defaultWorkClip },
  actions: { crank: crankClip },
};
const preference = motionPreference();
const sparks = new Particles(64);
let sequence;

function animateCrank({ actorId, actionId, targetFloor, targetScreen }) {
  sequence?.skip();
  const still = preference.reduced(settings.reduceMotion);
  cast.cue(actorId, 'work', { action: actionId, look: targetFloor, duration: still ? 160 : 480 });
  setFinalLatchMark(); // Immediate and persistent in either motion mode.
  if (still) return;

  sequence = timeline({
    duration: 480,
    cues: [{ at: 112, run: () => {
      sparks.emit(targetScreen.x, targetScreen.y, bursts.impact);
      audio.play('crank-contact', { group: 'ceremony' });
    } }],
    draw: (ms) => setCameraNudge(keyAt([[0, 0], [96, 5, 'out'], [480, 0, 'inOut']], ms)),
    finish: () => { setCameraNudge(0); sparks.clear(); audio.stopGroup('ceremony'); },
  });
  sequence.advance(0);
}

function drawActor(ctx, actor, rig) {
  const still = preference.reduced(settings.reduceMotion);
  const pose = poseAt(castClip(actor, clips), actor.age, still);
  drawCutout(ctx, rig, pose); // Caller has already translated canvas to the projected foot.
}
```

When the player changes settings, skip the active sequence whenever the resolved preference
is reduced. Do the same on scene reset or when returning from a suspended tab if old sounds
would be stale. Unsubscribe on scene teardown. Use one owner for a camera track and clear
that track before a new one starts. If several timelines share the particle pool or audio
bus, finish releases only effects and voices owned by that sequence.

In the source checkout, the sluice fixture `harness/cli/test/fixtures/anim-good/game/scene.js` runs this integration
with the live H2 cast and projector, a keyed Canvas rig, water particles, a local camera track,
a contact event and a static reduced variant. Its test `harness/cli/test/anim.test.mjs`
copies both kits into a temporary package and serves it through the normal runtime.

## Match the timing to the material

| Starting preset | Anticipation peak | Contact | Actor/prop hold | Settled | Presentation |
| --- | ---: | ---: | ---: | ---: | --- |
| Smooth | 104 ms | 150 ms | 44 ms | 480 ms | Cubic wind-up and recovery, smooth follow, subtle UI scale. |
| Pixel | 100 ms | 150 ms | 50 ms | 450 ms | 50 ms exposures, snapped atlas changes, hard-edged meter and badge transitions. |
| Clay | 120 ms | 160 ms | 80 ms | 560 ms | 40 ms exposures, broad compression and rebound, weighted panel entrance. |
| Paper | 84 ms | 126 ms | 42 ms | 420 ms | 42 ms exposures, restrained scale and offset like shifting layers, four-step panel motion. |

On input paint immediate acknowledgement at the actual control. Sample `impactAt(preset, elapsed, still)`
from a single elapsed clock. Its `poseMs` holds the actor and the pressed prop at contact while the
rest of the world, controls and rules continue. Scale around the planted point with `sx` and `sy`.
Send sound, local particles and `camera.bump(preset.shake)` from the first crossing of
`contacted`. A frame can skip across contact, so keep a per-event latch. Darken, stamp or change
the shape of the actual target. Put a number pop at the contact point, then let the final mark
and result label carry the count. `numberPopAt` returns a stationary, fully opaque sample for an
accepted event under reduced motion. End that cue with a semantic state change.

Use `frameBetween(actor, object, .5)` as a normal follow target when both are important.
`createFeelCamera(initial).update(deltaMs, target, reduced)` returns a world centre in `x/y`,
a zoom multiplier and decorative screen offsets `dx/dy`. Project the world and its hotspots with
that same transform. Keep screen-fixed UI outside it. For a result, try
`cutaway({ focus: object, zoom: 1.06, enter: 180, hold: 180, exit: 250 })` and check the shot
at phone width. Use a single world camera. On scene changes call `reset()`. Under reduced
motion follow the essential view with zero shake and no cutaway.

Create one `createUiMotion(style, isReduced)` per scene. Call `enter(panel)` and `exit(panel)`
around the host's panel and focus state transitions. Style `:hover`, `:focus-visible`, `:active`
and `:disabled` with clear borders and colours. On an accepted press call `press(button)`.
Use `toast(node)` for a short local update and `reveal(node)` for the result. Assign locale text
and appropriate semantics in the host. Set keyboard focus when opening a panel and move it to
the invoker when closing. On a preference change that enables reduction, call `settle()` and
commit the matching static world state.

## Use a state controller

Call `set(state, revision)` with `idle`, `walk`, `work`, `react` or `celebrate`. Reusing the
same pair keeps the current pose progressing. Increment the revision to replay a distinct event.
The host decides when gameplay states end. On reset or snapshot restore, recreate the
controller or dispose it and create a new one to drop transient motion.

- `createPartsAnimator(clips, { blend, exposure })` returns a pose from `advance(deltaMs, still)`
  for the existing `drawCutout` tree. The blend runs from the last shown pose and interpolates
  the shortest local angular path. Pin the hand or sole from the same contact coordinates as
  the world. The [procedural press rig example](../gallery/art.js) demonstrates a two-bone grip and a planted body.
- `createSpriteAnimator(clips, { exposure })` returns an atlas rectangle for `drawSprite`.
  Author one sole pivot across states. Pixel motion hands off on the next exposure. Match the
  entrance silhouette across atlas clips to make the handoff read. Use an explicit `still`
  frame for every consequential state. The workshop bakes its parts poses into an atlas and
  samples the result through this path.
- `createThreeAnimator(THREE, gltf, kayKitClips)` builds one mixer for one loaded character.
  Pass the whole GLB response from `GLTFLoader`; use `set(state, revision)` and
  `advance(deltaMs, reduced)` in the view. It crossfades the current action weights and
  continues outgoing clips during a transition. The still time is in seconds. Save gameplay
  location on an outer group, inspect local root travel at export and call `dispose()` when
  removing the actor. Copy the licence and asset provenance for any shipped character.
  [Ready-to-use model families](families/README.md) · [3D renderer animation system](https://threejs.org/manual/pages/animation-system.html)

## Open the workshop

Run `node harness/skills/ga-animation/gallery/preview.mjs` from the repo and open the printed loopback URL.
Tap an object in either pane. Both copies of the sample receive the same input. The Instant
pane applies the visible result in one frame. The motion pane plays the material's timing
before revealing the same result. Mail Routes uses smooth timing, Bakery Batch uses pixel
timing, River Seals uses paper, and Skate the Line uses clay timing on the cel-shaded 3D rider. The workshop's skate jump is
available on any tap so you can replay its motion. The standalone style sample uses its timed
jump. The gallery supports `?lang=en` and `?lang=zh-CN`, honors reduced motion, and includes
a preview of the bundled character rigs.
