# Canvas asset unification

`unify.js` is a standalone ES module for Canvas 2D sprites, cutouts and raster billboards. Copy it
to `game/lib/unify.js` in the playable package. Import it from the renderer, outside the rules
kernel. Transcribe the chosen palette ramps, outline and lighting from `design/art.md`. Use the
same recipe for each family in a scene. Set swatches per atlas to preserve material and team
identity as different source colours converge on the same paint.

```js
import { createArtPass } from './lib/unify.js';

const art = createArtPass({
  ramps: {
    cloth: ['#211e2c', '#4a556c', '#76939a', '#b6d1c1'],
    leather: ['#2a1d1d', '#764132', '#ac6b4b', '#e5bb80'],
  },
  defaultRamp: 'cloth',
  outline: { width: 2, color: '#1b171f' },
  light: { direction: [-0.6, -0.4, 0.7], ambient: 0.65, key: 0.75 },
  shadow: { color: '#261f29', opacity: 0.4, radiusX: 22, radiusY: 7 },
});

const sheet = new Image();
sheet.src = './assets/crew.png';
await sheet.decode();
const frame = art.prepare(sheet, {
  region: [0, 0, 128, 128],
  width: 96,
  height: 96,
  anchor: [48, 88],
  swatches: {
    '#498ac4': 'cloth', '#254273': 'cloth',
    '#ad6039': 'leather', '#663925': 'leather',
  },
});

// Paint ground, then ground shadows, then actors in world depth order.
art.drawShadow(ctx, actor.groundX, actor.groundY);
art.draw(ctx, frame, actor.x, actor.y);
```

- **Palette.** Ramps run dark to light. The nearest source swatch picks a material ramp, and
  source luminance under the art bible's light picks the shade. With no swatches the whole frame
  uses the default ramp. Add representative source swatches where cloth, skin, tools or team
  colours meet. Compare colliding materials in the style frame before adding more variants.
- **Outline.** The integer width is measured in prepared-frame pixels and expands the alpha
  silhouette, including around holes. Outline padding is automatic. Keep outlines off seamless
  tiles and scenery planes by preparing those with width zero. Set `smoothing: true` for painted
  source resizing and leave it off for pixel art. Prepare frames at their target resolution and
  draw them at the same canvas scale to keep the visible line weight consistent.
- **Light.** Direction points toward the key. Positive X is right, positive Y is down and positive
  Z faces the camera. The Canvas pass uses a shallow curved surface to simulate a shared key and
  ambient fill. Prefer neutral source shading where possible and inspect baked-in highlights at
  play scale. For phase colourways, prepare each preset once and swap cached frames as the phase
  changes.
- **Contact.** `region` is an atlas rectangle in source pixels. `anchor` is the planted point in output
  pixels before outline padding and defaults to bottom centre. Reuse the same grounded point across
  frames. On jumps, move the sprite independently of its shadow. Radius and opacity come from
  the same scene recipe. Draw shadows on visible receiving surfaces and behind the actors.

Prepare each frame once per resolution and light preset when loading an area. The render loop can
then draw the prepared canvas or upload it to a texture atlas. Use local or CORS-enabled images
because pixel remapping reads Canvas data. The pass leaves the source files unchanged. If you
export any prepared sprites to disk, retain the upstream licence and author and list each shipped
file separately. Keep a copy of any required licence or notice and include credits for your changes.

## 3D scenes

For meshes, carry the same art-bible recipe into the scene's materials and lights. Apply the
palette to albedo or material colours while retaining roughness and normal maps as data. Use
one directional key with environment or hemisphere fill. For outlined styles, use a shared
screen-space width and test it at near and far camera distances. Enable shadow casting on the
key and actors, receiving on the ground, and fit the shadow camera to the playable view. Check
that transparent billboards receive the same light treatment only once. Inspect grounded poses
and the busy play frame before using the recipe on a full level.
