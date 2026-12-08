# Code-art craft: making code-drawn web game art look finished

A working handbook for art that is drawn by code (2D canvas, SVG or a browser 3D renderer) and polished
in short rounds against real references. It is written for the agent that draws, and for the
independent reviewer who has to say why something looks cheap.

Use the [art-direction checklist](../SKILL.md#code-art-craft)
for the order of work. §§2–14 give implementation techniques, and §15 applies them to a bank lobby.
The [review rubric](../../ga-art-review/references/rubric.md) describes the live checks. §16 lists the sources. Numbers marked *house* are our own starting
values, not taken from a source. Calibrate them on the reference board and change them in
`design/art.md` when the references disagree.

All recipes are plain JavaScript for `CanvasRenderingContext2D`. They are written to be copied
into a game's `art.js` and adapted, not imported.

---

## 1. Why code art looks unfinished, and the order of work

Code art looks cheap for the same few reasons almost every time:

| Tell | What the eye sees | Where it comes from |
|---|---|---|
| Flat fills with a uniform outline | Clip-art or a vector icon set, not a world | `fill()` and then `stroke()` with one ink colour and width on every shape |
| No value plan | Everything is mid-grey once colour is removed, so there is no focal point | Colours picked one by one, never checked in greyscale |
| Light that is mentioned but never drawn | Objects float, with no form and no ground contact | No form shadow, cast shadow or contact shadow, and "lamp glow" is a faint alpha blob |
| Primitive characters | Lollipop heads on rectangles, stick legs, dot eyes, one body recoloured | Character built from `arc`, `rect` and `lineTo` with no construction |
| Mechanical repetition | Stripes, planks and panels at an exact period | `for (x = 0; x < W; x += 36)` with no jitter or variation |
| Blur | Soft edges and mushy text inside the canvas | Backing store smaller than the device pixels it covers (§14) |
| Dead motion | Things slide linearly; idle is still or uniformly jittery | `lerp` on raw `t`, `Math.random()` shake, nothing overlaps |
| UI from another product | A web form glued under a picture | DOM panels styled independently of the world's materials |

---

## 2. Value structure and composition

### Numbers (*house*, calibrate on `design/refs/`)

- Greyscale range of the play area, using the perceptual lightness channel: 2nd percentile ≤ 0.25 and 98th percentile
  ≥ 0.85. This guarantees a real black and a real light somewhere.
- Dominant value group: ≥ 45% of the stage area.
- Focal region: its local contrast is the highest in a 4×4 grid of the squint view (§17, check
  A4). Dense diorama references are fairly uniform in edge density (max/median 1.2–1.4), so the
  focus comes from contrast, the UI frame, bubbles and camera push-in, not from detail alone.
- The UI bands take ≤ 30% of the viewport on desktop at the shot size, and no band is more than
  half empty.

### Recipe: value-plan preview mode

Every game gets a debug mode that shows the frame in greyscale, and a blurred version for the
squint test. Check it every round.

```js
// ?ga_view=grey or ?ga_view=squint, applied to the composited frame after drawing.
function debugView(ctx, mode) {
  if (!mode) return;
  const { width: w, height: h } = ctx.canvas;
  const img = ctx.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    // Relative luminance weights. Close enough for a value check without linearising.
    const y = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    d[i] = d[i + 1] = d[i + 2] = y;
  }
  ctx.putImageData(img, 0, 0);
  if (mode === 'squint') {          // downscale to 1/16 and back: what survives is the value plan
    const s = document.createElement('canvas'); s.width = Math.max(1, w >> 4); s.height = Math.max(1, h >> 4);
    s.getContext('2d').drawImage(ctx.canvas, 0, 0, s.width, s.height);
    ctx.imageSmoothingEnabled = true; ctx.drawImage(s, 0, 0, w, h);
  }
}
```

---

## 3. Colour

### Numbers (*house*)

- A ramp has 5 steps: deep shadow, shadow, base, light, highlight. Perceptual lightness steps of about
  0.08–0.12, with hue shifted 8–20° per step toward the light colour going up and toward the
  ambient colour going down. Chroma peaks at the base or light step and drops 30–50% at the
  highlight.
- The number of hue families is set by the references, not by a fixed rule. The owner's bank
  reference has 10–12 15° bins above 2% of chromatic pixels (§13.1). Consistency comes from role
  organisation and shared ramps, not from few hues. Stay within ±2 bins of the board (§17 A5).
- High-chroma pixels (perceptual chroma > 0.12): ≤ 10% of the frame, and most of them in the focal
  region and the signal elements.

### Recipe: perceptual palette ramp (outputs sRGB hex, so it works in every canvas)

```js
// Convert between perceptual L/a/b and linear sRGB (Ottosson 2020). Hex in, hex out.
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function hexToOklch(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => toLin(v / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  return { L, C: Math.hypot(A, B), h: (Math.atan2(B, A) * 180 / Math.PI + 360) % 360 };
}
function oklchToHex({ L, C, h }) {
  const A = C * Math.cos(h * Math.PI / 180), B = C * Math.sin(h * Math.PI / 180);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ].map((v) => Math.round(Math.min(1, Math.max(0, toSrgb(v))) * 255));
  return '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
}
// Shortest signed hue distance, so hues can be pulled toward a target hue.
const hueToward = (h, target, amt) => { const d = ((target - h + 540) % 360) - 180; return (h + d * amt + 360) % 360; };

// 5-step ramp around a base colour. lightHue = key light (e.g. warm lamp ~75),
// ambientHue = shadow fill (e.g. dusk blue ~265). Steps from deep shadow to highlight.
function ramp(baseHex, { lightHue = 75, ambientHue = 265, dL = 0.1, shift = 0.12 } = {}) {
  const b = hexToOklch(baseHex);
  return [-2, -1, 0, 1, 2].map((k) => {
    const L = Math.min(0.97, Math.max(0.12, b.L + k * dL));
    const h = k > 0 ? hueToward(b.h, lightHue, shift * k) : k < 0 ? hueToward(b.h, ambientHue, shift * -k) : b.h;
    const C = b.C * (k === 2 ? 0.6 : k === -2 ? 0.85 : 1);   // chroma peaks in the middle
    return oklchToHex({ L, C, h });
  });
}
// const WOOD = ramp('#b07a4f'); // [deep, shadow, base, light, highlight]
```

---

## 4. Light and material in canvas 2D

### The light model to draw (from the classic academic sequence)

Every lit object shows, in this order from the light: **highlight → light (local colour) →
core shadow (the darkest band just past the terminator) → reflected light (a dim bounce from
the floor or nearby surfaces) → cast shadow → contact or occlusion shadow** (the darkest,
tightest shadow where the object touches the ground). Drawing even three of these (light, core
or form shadow, contact shadow) turns a sticker into an object. The cited rendering study
(2014) is the usual reference for this sequence.

Rules we apply:

- **One key light direction for the whole frame**, written in `art.md` as a unit vector, used by
  every shading function. A second, colder fill (the ambient light) colours the shadows.
- **Shadows are hue-shifted and multiplied, never black at an alpha.** Use the ambient ramp's
  deep step with `globalCompositeOperation = 'multiply'`.
- **Every object that stands on something gets a contact shadow.** A tight dark core plus a wide
  soft falloff.
- **Rim light separates characters from the background.** Give each role a recognizable silhouette
  first, then use rim highlights for separation from the scene.
- **Material is mostly in the highlight**:

| Material | Value range | Highlight | Texture | Notes |
|---|---|---|---|---|
| Polished brass and gold | Very wide (near-black to near-white) | Crisp bands along the form, tinted by the light | Faint brushed streaks | Dark reflections are what make metal look metallic. A uniform yellow reads as plastic. |
| Marble | Narrow, light | Broad and soft, with one crisp sheen at a grazing angle | Veins from fBm (§5), very low contrast mottling | The veins wander and branch, they are never one bezier |
| Varnished wood | Mid | Soft streak along the grain | Grain stretched 20–40× along the plank, plank-to-plank tone jitter | Plank ends are staggered, seams are darker below and lighter above |
| Cloth | Mid, low contrast | None or very soft | Folds from the silhouette, fine weave noise | Folds radiate from stress points (shoulders, elbows, waist) |
| Paper | Light, narrow | None | Fibre noise, slight edge darkening | Off-white, never pure `#fff` |
| Skin | Mid-light | Soft on forehead, nose and cheek | None at game scale | A warm, saturated band at the terminator stands in for subsurface scattering |
| Glass and windows | Takes the value of what is behind or reflected | One diagonal sheen streak | None | Darker at the top inside a lit room at night |

### Recipe: form shading for any closed `Path2D`

```js
// L = unit vector from the key light toward the scene (light from upper left => {x:0.6, y:0.8}).
// rampArr = [deep, shadow, base, light, highlight] from ramp().
// b = the shape's bounds {x, y, w, h} in the current user space; size = max(b.w, b.h).
// rim = {x, y, w, color}: (x, y) = unit vector from the RIM light toward the scene (a back light
// at lower right => {x: -0.7, y: -0.2}); the lit strip of width w appears on the edge facing it.
function shadeShape(ctx, path, b, rampArr, L, { core = 0.18, rim = null } = {}) {
  const size = Math.max(b.w, b.h);
  const m = ctx.getTransform();
  ctx.save();
  ctx.clip(path);                                   // everything stays inside the silhouette
  ctx.fillStyle = rampArr[1]; ctx.fill(path);        // 1 whole shape in form shadow
  ctx.translate(-L.x * size * core, -L.y * size * core);
  ctx.fillStyle = rampArr[2]; ctx.fill(path);        // 2 lit part = shape shifted toward the light
  ctx.setTransform(m);
  const cx = b.x + b.w / 2 - L.x * b.w * 0.25, cy = b.y + b.h / 2 - L.y * b.h * 0.25;
  const hl = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(b.w, b.h) * 0.45);
  hl.addColorStop(0, rampArr[3] + 'cc'); hl.addColorStop(1, rampArr[3] + '00');
  ctx.fillStyle = hl; ctx.fill(path);               // 3 soft light falloff toward the key
  const rf = ctx.createLinearGradient(0, b.y + b.h, 0, b.y + b.h * 0.7);
  rf.addColorStop(0, rampArr[2] + '55'); rf.addColorStop(1, rampArr[2] + '00');
  ctx.fillStyle = rf; ctx.fill(path);               // 4 reflected light from the floor
  if (rim) {                                        // 5 rim: shape minus a copy shifted away from the rim light
    const p2 = new Path2D(); p2.addPath(path);
    p2.addPath(path, new DOMMatrix().translate(rim.x * rim.w, rim.y * rim.w));
    ctx.clip(p2, 'evenodd');
    ctx.fillStyle = rim.color; ctx.fill(path);
  }
  ctx.restore();
}
```

The core-shadow crescent appears on the side away from the light because the lit fill is the
shape shifted *toward* the light. `core` of 0.12–0.25 of the shape size reads as a rounded form;
under 0.06 it reads as a misregistered print.

### Recipe: contact shadow and ambient occlusion

```js
function contactShadow(ctx, x, y, w, color = '#2a2540') {      // a hue-shifted dark, not black
  ctx.save(); ctx.globalCompositeOperation = 'multiply';
  for (const [r, a] of [[w * 1.3, 0.22], [w * 0.55, 0.45]]) {    // wide soft falloff + tight dark core
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color + Math.round(a * 255).toString(16).padStart(2, '0'));
    g.addColorStop(1, color + '00');
    ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.28); ctx.translate(-x, -y);
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r); ctx.restore();
  }
  ctx.restore();
}
// Corner AO: where a wall meets the floor, or the counter meets the floor, draw a vertical
// gradient band 12–24 px tall, multiply, from ramp[0] at 35% alpha to transparent.
```

### Recipe: lighting with a light map (day, dusk, night) instead of a veil

A translucent rectangle over the scene (`rgba(20,26,44,0.55)`) does not look like night. It
greys every colour toward one value and kills contrast and chroma. Real low light keeps local
contrast in lit areas and loses it in unlit ones. Build a light map and multiply it in:

```js
// lightCanvas has the same backing size as the stage. Rebuild it only when lights change.
function buildLightMap(lc, { ambient, lights }) {
  const g = lc.getContext('2d');
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = ambient; g.fillRect(0, 0, lc.width, lc.height);      // e.g. dusk '#6b6f9a', night '#3a3f66'
  g.globalCompositeOperation = 'lighter';                             // lights add
  for (const L of lights) {                                           // {x, y, r, color}
    const rg = g.createRadialGradient(L.x, L.y, 0, L.x, L.y, L.r);
    rg.addColorStop(0, L.color); rg.addColorStop(0.35, L.color + '99'); rg.addColorStop(1, L.color + '00');
    g.fillStyle = rg; g.fillRect(L.x - L.r, L.y - L.r, 2 * L.r, 2 * L.r);
  }
}
function applyLight(ctx, lc) {
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(lc, 0, 0);
  ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = 0.25; ctx.drawImage(lc, 0, 0);  // slight bloom on lit areas
  ctx.restore();
}
// Day: ambient near white (#fff4e6), lamps faint. Night: ambient deep blue, lamps strong and warm.
// Emissive things (lamp shades, lit windows) are drawn AFTER applyLight so they stay bright.
```

---

## 5. Texture via noise

### Recipe: seeded noise, fBm, and baking

The game kernel owns the random stream for rule outcomes. For a baked texture, derive a
sample from the material seed and integer lattice coordinates. Rebuilding a plank, moving
the camera or changing the order in which textures load will then produce the same grain.

```js
function hash2(ix, iy, seed) {
  let bits = Math.imul(seed ^ ix, 0x85ebca6b);
  bits = Math.imul(bits ^ iy, 0xc2b2ae35);
  bits ^= bits >>> 16;
  bits = Math.imul(bits, 0x27d4eb2d);
  return ((bits ^ (bits >>> 15)) >>> 0) / 0x100000000;
}
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
// Value noise; `period` makes it tile seamlessly (wrap lattice indices).
function vnoise(x, y, seed = 1, period = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const w = (i) => (period ? ((i % period) + period) % period : i);
  const a = hash2(w(ix), w(iy), seed), b = hash2(w(ix + 1), w(iy), seed);
  const c = hash2(w(ix), w(iy + 1), seed), d = hash2(w(ix + 1), w(iy + 1), seed);
  const u = fade(fx), v = fade(fy);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;     // [0,1)
}
// Non-tiling (default): detuned lacunarity + domain rotation between octaves (Quilez).
// Tiling (period > 0): exact lacunarity 2, no rotation, period doubles each octave.
function fbm(x, y, { octaves = 5, gain = 0.5, lac = 2.01, seed = 1, period = 0 } = {}) {
  let sum = 0, amp = 1, norm = 0, p = period;
  for (let o = 0; o < octaves; o++) {
    sum += amp * vnoise(x, y, seed + o * 17, p); norm += amp; amp *= gain;
    if (p) { x *= 2; y *= 2; p *= 2; continue; }
    const nx = 0.8 * x - 0.6 * y, ny = 0.6 * x + 0.8 * y;                // rotate between octaves
    x = nx * lac; y = ny * lac;
  }
  return sum / norm;
}
function bake(w, h, shader) {        // shader(x, y) -> [r,g,b] 0..255
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data;
  for (let pixel = 0; pixel < w * h; pixel++) {
    const x = pixel % w;
    const y = Math.floor(pixel / w);
    const [r, gg, b] = shader(x, y), k = (y * w + x) * 4;
    d[k] = r; d[k + 1] = gg; d[k + 2] = b; d[k + 3] = 255;
  }
  g.putImageData(img, 0, 0); return c;
}
```

A tile of `T` px built from `vnoise(x / k, …, period)` repeats exactly when `T = k * period`.
Bake large unique surfaces (floor, wall) at full size without `period`; bake small repeating
patterns (paper, cloth) with it.

### Material shaders (feed to `bake`; `mix` = per-channel lerp of two hex colours)

```js
const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return A.map((v, i) => v + (B[i] - v) * t); };
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

// Floor planks running left-right, 22 px tall, staggered ends, per-plank tone, stretched grain.
const wood = (R) => (x, y) => {
  const row = Math.floor(y / 22), off = hash2(row, 0, 7) * 160, col = Math.floor((x + off) / 160);
  const tone = (hash2(row, col, 9) - 0.5) * 0.25;                       // plank-to-plank variation
  const grain = fbm(x / 140, y / 3.5, { seed: row * 31 + col });          // stretched ~40:1 along the plank
  const rings = Math.abs(Math.sin(grain * 18));                           // figure lines
  let c = mix(R[1], R[3], 0.5 + tone + (grain - 0.5) * 0.5);
  c = c.map((v, i) => v * (0.92 + 0.08 * rings));
  const yIn = y % 22, xIn = (x + off) % 160;
  if (yIn < 1 || xIn < 1.5) c = rgb(R[0]);                                // seams
  else if (yIn < 2.5) c = c.map((v) => Math.min(255, v * 1.08));         // bevel catches the light
  return c;
};
// Marble: wandering veins (thin, dark, branching) over soft mottling.
const marble = (R) => (x, y) => {
  const n = fbm(x / 70, y / 70, { seed: 3 });
  const t = Math.sin((x * 0.012 + y * 0.005) * 6 + n * 9);
  const vein = Math.pow(1 - Math.abs(t), 14);                             // thin
  const mott = fbm(x / 25, y / 25, { seed: 5, octaves: 3 });
  return mix(R[3], R[2], 0.25 * mott + 0.55 * vein);
};
// Plaster wall: two-scale mottling plus a light falloff baked from the lamp position.
const plaster = (R, lamp) => (x, y) => {
  const big = fbm(x / 160, y / 160, { seed: 11, octaves: 3 }), fine = vnoise(x / 2.5, y / 2.5, 12);
  const fall = Math.max(0, 1 - Math.hypot(x - lamp.x, y - lamp.y) / lamp.r);
  return mix(R[1], R[3], 0.35 + 0.35 * fall + (big - 0.5) * 0.15 + (fine - 0.5) * 0.06);
};
```

---

## 6. Line work

- **Line weight is a hierarchy.** Outer silhouette lines are thickest, interior form lines
  thinner, texture lines thinnest. Background objects get thinner lines or none at all. One
  uniform `lineWidth = 3` on everything flattens depth and reads as an icon set (*house*: at
  1× scale, silhouette 2.5–3.5 px, interior 1–1.5 px, far background 0–1 px).
- **Coloured lines.** Draw a line in the deep step of the object's own ramp, not one global
  ink. A single ink is a deliberate comic-book choice. If you make it, keep it and add tapering
  (vary the width along the stroke) so it looks drawn.
- **Lighter lines on the lit side, heavier on the shadow side** suggests light even in a
  flat style.
- Prioritize distinctive silhouettes with rim highlights rather
  than dark outlines.

```js
// Tapered stroke along a polyline: thick in the middle, thin at the ends (brush feel).
function taperStroke(ctx, pts, w0, w1, color) {
  ctx.fillStyle = color;
  for (let i = 0; i < pts.length - 1; i++) {
    const t = i / (pts.length - 1), w = w0 + (w1 - w0) * Math.sin(Math.PI * t);
    const [a, b] = [pts[i], pts[i + 1]], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
    const nx = -dy / l * w / 2, ny = dx / l * w / 2;
    ctx.beginPath(); ctx.moveTo(a.x + nx, a.y + ny); ctx.lineTo(b.x + nx, b.y + ny);
    ctx.lineTo(b.x - nx, b.y - ny); ctx.lineTo(a.x - nx, a.y - ny); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(b.x, b.y, w / 2, 0, Math.PI * 2); ctx.fill();
  }
}
```

---

## 7. Choosing a stylisation per brief

Pick one stylisation and commit to it; mixing (vector characters on a painterly background,
pixel icons in a vector UI) is the most common source of "not one game" incoherence.

| Style | Looks finished when… | Costs in code | Pick it when the brief… |
|---|---|---|---|
| **Flat vector with painted light** (shapes plus gradients, form and contact shadows, noise texture) | values are planned, every shape is shaded, line weight is varied | Low–medium. Canvas 2D or SVG. Characters drawn from a parts kit | asks for "illustrated", "cosy", "pretty". Not a default for anything: there is no house style |
| **Painterly 2D** (soft edges, brush-like texture, lost-and-found edges) | edges vary (hard at the focus, soft elsewhere), there is colour noise inside planes | Medium–high. Needs many baked textured brush stamps | is moody or atmospheric, has few moving parts, and is mostly about mood |
| **Pixel art** (fixed low internal resolution, integer scaling) | there is a strict pixel grid, limited palette ramps, clean clusters, no mixed pixel sizes | Low per asset but needs discipline. Render to a small canvas, then scale by an integer with `imageSmoothingEnabled = false` | is retro, arcade or roguelike, or needs a very fast pipeline at small sizes |
| **Low-poly or toon 3D**, including the cutaway isometric diorama (§13.3) | the light is designed (key, fill, rim, AO), there are fog layers, the silhouette reads from the camera | Medium–high. Geometry, shaders, performance tiers | needs a camera that moves, real depth, or many units in space |
| **Diagrammatic or infographic** | the typography and grid are excellent, motion explains | Low | never as the whole game (Game-Anything always promises a world); only as the skin of an in-world instrument, map or blueprint |

Use the three studies in [art direction §4](../SKILL.md#4-develop-the-approved-direction-in-the-greybox-and-slice)
to choose a style that serves the brief and whose finish can be proved on the selected art
line. For an expressive cast, test the motion early. Use a constructed parts kit, a compatible
open rig or anchor-derived poses according to what holds up in the playable proof.

---

## 8. Character construction from a parts kit

### Principles

- **Proportions set the genre.** Chibi is 2–3 heads tall, cartoon 3–5, stylised 6–7, realistic
  7–7.5, heroic 8. The cited 1943 figure study discusses
  the idealised 8-head figure. Pick one range for the cast and stay in it.
- **Construct, don't assemble primitives.** A body is a torso mass (rib cage plus pelvis), a
  neck, shoulders that are wider than the head, arms that end in hands, and legs that end in
  feet. Even at 90 px tall, hands and feet (two or three shapes each) and a neck are what
  separate a character from a lollipop.
- **Silhouette first.** Every character kind must be identifiable from a filled black
  silhouette at play size. The TF2 paper treats distinct class silhouettes as a gameplay
  requirement. Vary height, width, head shape, headgear, the prop each carries, and pose. If
  two kinds differ only in colour, they fail.
- **Shape language for personality.** Round shapes read friendly or soft. Squares read stable
  or stubborn. Triangles and points read dynamic or threatening. Give each archetype a
  dominant shape (a round baker, a square smith, a tall triangular rich merchant).
- **Outfit as role.** What someone wears and carries should tell you what they want before any
  UI does: a depositor holds a full purse in front, a borrower carries a rolled plan under an
  arm, a panicked withdrawer clutches an empty bag high.
- **Expression and pose carry emotion.** Use eyebrows (angle), eyes (open, closed, wide, looking
  away), mouth (5–6 shapes), and the line of action through the body. A body that faces the
  camera with straight legs is a police lineup. Turn people three-quarter, tilt the head,
  weight one leg.
- **Variation without recolouring.** Have ≥ 3 body types per sex or age band, ≥ 4 head or hair
  shapes, and props per role. Recolour on top of that, never instead of it.

### Parts-kit data shape

```js
// One archetype = parts + proportions + palette slots. Randomise within, never across, archetypes.
const KIT = {
  body: { slim: { shoulder: 15, hip: 12, torso: 30 }, average: { shoulder: 17, hip: 15, torso: 30 }, stout: { shoulder: 19, hip: 21, torso: 28 } },
  head: { round: { rx: 11, ry: 11 }, long: { rx: 9.5, ry: 12.5 }, square: { rx: 11, ry: 10.5, corner: 4 } },
  hair: ['bun', 'parted', 'bald', 'curly', 'braid'],
  hat: ['none', 'bowler', 'cap', 'scarf', 'top'],
  outfit: { coat: {}, apron: {}, dress: {}, waistcoat: {} },
  prop: { purse: {}, emptyBag: {}, scroll: {}, ledger: {} },
  face: { brows: ['flat', 'worried', 'angry', 'raised'], eyes: ['dot', 'open', 'closed', 'wide'], mouth: ['smile', 'flat', 'o', 'frown', 'grit'] },
};
// Archetype example: baker = { body: 'stout', head: 'round', outfit: 'apron', prop by intent, palette: ['flour', 'wood'] }
```

### Recipe: construction order for a 2D character (each step is its own small function)

1. Contact shadow (§4).
2. Back arm and back leg in the shadow ramp (overlap gives depth).
3. Legs with knees and feet (feet point slightly outward; give shoes a sole highlight).
4. Torso as one `Path2D` with shoulders, waist and hips, shaded with `shadeShape`. Draw cloth
   folds from stress points as 1–1.5 px lines in the deep step.
5. Neck, then head (shaded; a warm terminator band on skin), ears, hair or hat as separate
   shapes that overlap the head outline.
6. Face: brows, eyes (with a one-pixel highlight at a fixed light-side position), nose (a
   single shadow tick on the side away from the light), and mouth.
7. Front arm with a hand (a mitten shape plus a thumb is enough at 90 px), holding the prop.
8. Rim light pass on the side away from the key light (§4), then the outline with weight
   hierarchy (§6).

Pose with a few angles (head tilt, torso lean, arm rotation) driven by state, and animate them
(§9). Keep the pivot at the feet so scale and squash read as weight.

**When to stop building and reuse**: if the brief needs many expressive, animated characters
(walk, sit, gesture, react) at more than about 120 px tall, evaluate a mature open-source
character or animation system before investing rounds in a hand-built kit. Record the decision
and licence in `game/assets/manifest.json`.

---

## 9. Animation in code: the 12 principles applied

The cited 1981 animation handbook sets out the
twelve principles: squash and stretch, anticipation, staging, straight-ahead and pose-to-pose
action, follow-through and overlapping action, slow in and slow out, arcs, secondary action,
timing, exaggeration, solid drawing, and appeal. Richard Williams's *The Animator's Survival
Kit* (2001) is the practical companion on timing and spacing. How each principle maps to code:

| Principle | In code |
|---|---|
| Squash and stretch | Scale about the contact point, preserving area: `sy = s`, `sx = 1 / s`. Use it on landing coins, bouncing UI chips, a character's hop. Keep it to 0.8–1.2 except for comedy (*house*). |
| Anticipation | Before the main move, a small opposite move for 60–150 ms: a coin dips before it flies, a character leans back before stepping, a button sinks before the panel opens. |
| Staging | Only one thing moves big at a time. Dim, slow or freeze the rest during an event (the day summary, the run starting). |
| Straight-ahead vs pose-to-pose | Pose-to-pose means keyframed tweens between authored poses (UI, gestures). Straight-ahead means simulation (particles, springs, cloth). |
| Follow-through and overlap | Parts settle after the body stops: hair, a hat, a coat hem, a carried bag. Use a spring per secondary part, offset in phase. |
| Slow in and slow out | Ease every tween (formulas below). Linear motion only for constant mechanical motion (a clock hand, a conveyor). |
| Arcs | Thrown and moving things travel on arcs, not straight lines. Use a parabola or bezier for coins and a head bob on a walk. |
| Secondary action | Supporting motion: a customer taps their foot while waiting, a lamp sways when the door slams, coins clink in a stack. |
| Timing | The number of frames sets weight. Light things are fast and bounce; heavy things are slow and settle. See the timing table below. |
| Exaggeration | Push key poses beyond realism at the moment of meaning (the run starts: arms higher, crowd lean bigger). |
| Solid drawing | Characters keep volume when they turn or squash. Don't let parts swim or detach. |
| Appeal | Clear silhouettes, an asymmetric pose, readable faces. |

### Easing formulas (t in [0,1])

The easing equations below follow the cited 2001 treatment of motion and tweening. The forms
below are the ones widely used in open-source easing sets.

```js
const easeOutCubic   = (t) => 1 - Math.pow(1 - t, 3);
const easeInCubic    = (t) => t * t * t;
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutBack    = (t, c1 = 1.70158) => { const c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }; // ~10% overshoot
const easeOutElastic = (t) => (t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI / 3)) + 1);
// Frame-rate independent smoothing toward a target (use instead of x += (target - x) * k):
const approach = (x, target, rate, dt) => x + (target - x) * (1 - Math.exp(-rate * dt));
// Damped spring for follow-through. zeta < 1 wobbles, zeta = 1 is critically damped.
function spring(s, target, dt, freq = 6, zeta = 0.45) {   // s = {x, v}; freq in Hz
  const w = 2 * Math.PI * freq;
  s.v += (w * w * (target - s.x) - 2 * zeta * w * s.v) * dt;  // semi-implicit Euler
  s.x += s.v * dt; return s.x;
}
```

Use `dt` clamped to ≤ 1/30 s so a background tab does not explode the springs.

### Recipe: a coin transfer with anticipation, arc, squash and settle

```js
// One coin of a burst. Stagger 35–70 ms with jitter so a burst never reads as a "caterpillar".
function coinAt(c, now) {
  const t = (now - c.start) / c.dur;                 // dur ~ 420–560 ms
  if (t < 0) return null;
  if (t < 0.12) {                                    // anticipation: dip 4 px, slight squash
    const k = easeOutCubic(t / 0.12); return { x: c.sx, y: c.sy + 4 * k, sx: 1 + 0.15 * k, sy: 1 - 0.15 * k };
  }
  const u = Math.min(1, (t - 0.12) / 0.78), e = easeInOutCubic(u);
  const x = c.sx + (c.tx - c.sx) * e, y = c.sy + (c.ty - c.sy) * e - Math.sin(Math.PI * u) * c.h; // arc
  if (t < 0.9) { const s = 1 + 0.1 * Math.sin(Math.PI * u); return { x, y, sx: 1 / s, sy: s, spin: u * 6 }; }
  const k = (t - 0.9) / 0.1;                         // land: squash then settle
  const s = 1 - 0.25 * Math.sin(Math.PI * Math.min(1, k)); return { x: c.tx, y: c.ty, sx: 1 / s, sy: s, done: t >= 1 };
}
// Draw: translate to (x, y), scale(sx, sy) about the coin's bottom; the spin is a horizontal
// scale of |cos(spin)| with the coin's edge drawn as a darker ellipse when it is thin.
```

### Idle and walk

```js
// Breathing: pivot at the feet, 1–2% vertical scale, period 2.8–4 s, random phase per person.
const breathe = (p, now) => 1 + 0.015 * Math.sin((now / 1000) * (2 * Math.PI / p.breathPeriod) + p.phase);
// Walk: two body bobs per stride, legs opposed, arms counter-swing, head lags by ~0.1 cycle.
function walkPose(phase) {           // phase in cycles
  const a = phase * 2 * Math.PI;
  return { bob: -Math.abs(Math.sin(a)) * 2.5, legL: Math.sin(a) * 0.5, legR: -Math.sin(a) * 0.5,
           armL: -Math.sin(a) * 0.35, armR: Math.sin(a) * 0.35, head: Math.sin(a - 0.6) * 0.04 };
}
// Blink: every 2–6 s (random), eyes closed for 100–140 ms.
```

### Timing table (*house*, at 60 fps; tune against references)

| Event | Duration | Ease |
|---|---|---|
| Hover response | 80–120 ms | easeOutCubic |
| Button press (down / up) | 60 / 120 ms | easeOutCubic / easeOutBack |
| Panel or card enter | 220–320 ms | easeOutCubic or easeOutBack |
| Panel exit | 150–200 ms | easeInCubic |
| Coin flight | 420–560 ms | anticipation + easeInOutCubic + settle |
| Customer step to the counter | 600–900 ms per 100 px | walk cycle 1.6–2 strides per second |
| Impact hold (hit-stop) | 40–80 ms | none |
| Screen flash | 1–3 frames | none |
| Screen shake | 150–400 ms | decaying trauma (§11) |

---

## 10. Environment set dressing and detail density

- **Three density zones.** The focal zone has the highest detail and sharpest edges. The
  secondary zone, where play also happens, has medium detail. The rest is calm, with large
  shapes, texture, and light falloff. Calm does not mean empty: a calm wall still has plaster
  mottling, a light gradient, a baseboard and corner AO.
- **Storytelling props in clusters.** In a bank: a ledger and inkwell, a brass bell, a rubber
  stamp and pad, a nameplate, a pen on a chain, a cash drawer, rope stanchions, notices pinned
  to a board, a calendar, a safe-deposit wall. Group props in clusters of three (big, medium,
  small) with overlap, not spread evenly.
- **Wear where hands go.** Darker, smoother wood on the counter edge, a worn path in the rug
  toward the teller, a polished brass rail where people lean.
- **Break repetition.** Every repeated element (planks, stripes, panels, chairs) gets per-item
  jitter in tone (±4–8% L), size (±3–6%), rotation (±1–2°) and spacing, plus one or two
  intentional exceptions: a missing tile, a different chair, a crooked frame.
- **Each object's state is visible.** Use the game's data to drive dressing: the vault fullness
  shown as stacks, the loan board as pinned cards, the crowd outside as the town's fear. This is
  what "art from the game's own data" means.
- **Fill the frame.** Nothing outside the game is visible: no letterbox bars and no void around
  the stage. Extend the world (more wall, floor and ceiling) to any aspect ratio rather than
  pillar-boxing it.

---

## 11. Depth and effects

### Depth

- **Atmospheric perspective.** Distant things get lighter, lower in contrast, lower in
  saturation and closer to the sky or haze colour. Apply the same effect more subtly indoors
  so the back wall has less contrast than the counter.
- **Parallax.** Layers move at speeds proportional to 1/depth when the camera or the window view
  moves, even by a few pixels (a slow drift outside the window, a sway when the camera shakes).
- **Depth of field.** Soften the far layer slightly. `ctx.filter = 'blur(…)'` is not Baseline
  (browser API documentation marks it "Limited availability"), so blur by downscale-and-upscale of an offscreen layer,
  baked once.
- **Edge control.** Hard edges at the focal point, softer edges in the background. Mixing lost
  and found edges is a large part of what makes painted art look intentional.

```js
// Cheap blur for a baked far layer (works in every browser): draw at 1/f scale, then scale back.
function softLayer(src, f = 3) {
  const s = document.createElement('canvas'); s.width = Math.ceil(src.width / f); s.height = Math.ceil(src.height / f);
  const g = s.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, s.width, s.height);
  const o = document.createElement('canvas'); o.width = src.width; o.height = src.height;
  const og = o.getContext('2d'); og.imageSmoothingQuality = 'high'; og.drawImage(s, 0, 0, o.width, o.height); return o;
}
// Atmosphere: after drawing a far layer, fill it with the haze colour at 15–35% using 'source-atop'.
```

### Effects (VFX) timing and readability

- **Three phases**: anticipation (build-up, telegraph) → impact (the brightest and biggest moment,
  1–3 frames) → dissipation (longest, decaying). Most cheap effects have only the middle.
- **Size feedback to the action.** Add tweening, colour, flashes and particles one at a
  time so they remain distinct. A deposit gets a soft clink. A bank run can change the whole
  room. Check that the strongest effect still leaves the next action readable.
- **Drive screen shake with decaying noise amplitude.** Keep a 0–1 impact value and let it
  decay over time. Square the value to taper the motion and scale coherent noise by that magnitude.

```js
function shakeOffset(cam, now, dt) {
  cam.trauma = Math.max(0, cam.trauma - dt * 1.6);              // decays in ~0.6 s from 1
  const m = cam.trauma * cam.trauma, t = now / 1000 * 18;        // smooth noise at ~18 Hz
  return { x: (vnoise(t, 0, 91) - 0.5) * 2 * 10 * m, y: (vnoise(0, t, 92) - 0.5) * 2 * 6 * m, rot: (vnoise(t, t, 93) - 0.5) * 0.02 * m };
}
```

- **Particles**: few, purposeful (6–20 per event, *house*), with size over life (fast grow,
  slow shrink), colour over life (hot to cool, bright to the shadow ramp), and alpha fading to
  zero. Spawn from the source, on arcs, with drag.
- **Glow**: additive (`'lighter'`) only over dark backgrounds and in small areas. On a light
  background additive blending washes to white and reads as "cheap glow". Prefer a light-map
  contribution (§4) or a tinted `'screen'` at low alpha.
- **Telegraphing state**: a rumour should be *seen* before it is read. The crowd grows, people
  glance at each other, the newspaper flips onto the counter with a thump, and only then does
  the text appear.

---

## 12. UI art integration

- **One world, one material family.** The UI is made of materials from the world (for a 1920s
  bank: ledger paper with ruled lines, brass plates, dark varnished wood, ink stamps, enamel
  signs), in the same palette ramps, lit from the same direction (a 1 px light edge on the
  light side, a shadow on the other).
- **Diegetic where it helps.** Show the state in the world first (vault stacks, crowd, loan
  board); the HUD repeats it compactly. In-world readouts make the world feel alive and
  reduce the HUD.
- **No empty panels.** A panel that is more than half empty at its typical state is a layout
  bug. Size panels to content, or fill them with the world.
- **Typography matches the period and the material.** One display face for titles and signage
  (it can be canvas-drawn lettering), one text face for reading. Use tabular figures for
  numbers that change.
- **Overlays never cover the focal point.** Toasts and summaries go in reserved bands, and a
  modal dims the world with a tinted multiply rather than flat black at an alpha.
- **Generate UI textures with the same code** and hand them to CSS, so DOM and canvas share
  materials:

```js
// Example: bake the art bible's UI material once (here a paper; use your own game's material and
// colours - brass, glass, chalkboard, enamel, ice...) and use it as a CSS background.
const paper = bake(256, 256, (x, y) => {           // 256 = 8 * 32 = 2 * 128: seamless tile
  const f = fbm(x / 8, y / 8, { seed: 21, octaves: 3, period: 32 }), g = vnoise(x / 2, y / 2, 22, 128);
  return mix('#efe3c9', '#f7efdd', 0.55 + (f - 0.5) * 0.35 + (g - 0.5) * 0.12);
});
document.documentElement.style.setProperty('--paper', `url(${paper.toDataURL()})`);
// CSS: .panel { background: var(--paper) repeat, #f4ead8; border: 2px solid var(--wood-deep);
//   box-shadow: inset 0 1px 0 #fff6, inset 0 -2px 0 #0002, 0 3px 0 var(--wood-deep), 0 8px 18px #2a254033; }
```

---

## 13. Graphic identity: frame, background, UI and characters as one art direction

Sections 2–12 make each element finished. This section makes them **one game**. A graphic
identity is a single concept that explains every visual choice on screen: the frame around the
world, the space outside the world, the UI skin, the characters, and the big moments. The test:
crop any 10% of a screenshot (a button, a corner of background, one character) and the game is
still recognisable. When the identity is missing, a polished world still sits inside what looks
like a generic web app.

### 13.1 Framing a management game

| Layer | What it does | The principle |
|---|---|---|
| Frame concept | The whole play screen is presented as a surveillance feed, with a "CAM 01" tag and a replay transport bar. The camera pushes in for dialogue and action, and pulls out to the full floor | **The frame itself tells the fiction.** Choose a framing device that comes from the theme, and let the camera direct (push in on the event, pull out to show the whole). |
| Outside the world | The room floats on a designed graphic plane: pop-art halftone dots with diagonal bands. Its colours change with the phase (blue and navy when calm; orange and red when tension rises) | **The space outside the world is designed, and it is information.** A state-driven background replaces both void and letterbox. |
| World | A cutaway isometric diorama: front walls removed, wall thickness visible, a checker floor, chunky toy-scale props (filing cabinets, counters, plants, safe), every object at one consistent scale | **The whole space is legible at once.** A dollhouse view shows the floor plan, the queue and the vault together, and the visible wall thickness makes it read as a crafted object. |
| UI skin | Comic-panel boxes with thick navy outlines, hard offset shadows, slanted label tabs, cream paper fills, yellow accent buttons, and keycap hints | **UI and background are one system.** They share the navy, yellow and cream, the line weight and the angle language, so the UI looks drawn by the same hand as the background. |
| Characters | Paper-cutout standees: a white die-cut border, a dark thin outline, a soft shadow, floating round hands, fabric prints (stripes, knit, floral), strong head and hat shapes, and minimal faces | **A simple character looks finished when it has a consistent material conceit** (here, paper): border, texture, shadow, and a silhouette rule. Simplicity is not the problem; inconsistency and missing finish are. |
| Expression | Speech bubbles with a circular portrait of the speaker and a name tag; small name tags and "…" thought markers over heads | **Characters speak in the world.** Portrait plus bubble carries emotion even when the in-world figures are tiny. |
| Ceremony | A dice check takes over the bottom panel: two big dice, a "?" for the unknown, and a large red difficulty number | **Turn the key calculation into a moment** with build-up, a reveal and a result. |

### 13.2 Building an identity for a new game

1. **Pick one concept from the theme**, not from another game. Ask: what object or medium does
   this world live in? (A ledger, a newspaper, a banknote, a board game, a stage play, a
   security monitor, a shop window, a museum diorama.) What is the most characteristic graphic
   craft of the period and place? (Woodblock, engraving, Art Deco, enamel signage, comic,
   risograph.)
2. **Derive the four layers from the concept**, and write them into `design/art.md` under
   `## Identity`:
   - the **frame** (what device surrounds the play: the page, the monitor, the stage);
   - the **background** (the pattern family and how its colours map to game states);
   - the **UI skin** (panel shape, outline weight, shadow type, tab or label shape, button
     press, type);
   - the **character conceit** (the material the people are "made of", their border, texture
     and silhouette rule).
3. **Share three things across all layers**: the same small UI palette (an ink, a paper and one
   accent, plus the role colours), the same line weight and shadow style, and the same angle or
   corner language (rounded vs slanted vs scalloped).
4. **Map state to the identity**, not to overlays: calm, tension, crisis and night are different
   background colourways and light maps (§4), never a translucent rectangle.
5. **Design the two or three ceremonies**: the moments the game is about (for bank-run: approving
   a risky loan, the night's ledger, the run starting, the central bank call). Each gets
   staging, anticipation, a reveal and an aftermath (§9, §11).
6. **Check identity with crops.** Cut ten random 10% crops from the shots. Each should be
   recognisable as this game, and none should look like a default web component.

**Visual directions for a bank-management game**

| Concept | Frame | Background (state → colour) | UI skin | Characters |
|---|---|---|---|---|
| **Banknote engraving** | The lobby is framed like a banknote vignette, with an engraved border and serial numbers | Guilloche rosettes and line-engraving hatching. Teal-green calm → sepia when rumours spread → vermilion during the run → indigo at night | Ledger-paper panels with guilloche edges, ink-stamp buttons, serial-number type for figures | Cut-paper standees with a cream die-cut border; speech-bubble portraits drawn as engraved cameos |
| **Evening newspaper** (号外) | The screen is a broadsheet page, and the lobby is its photo plate | Newsprint halftone. Ink and paper colour shift by state (the run is an extra edition in red ink) | Column rules, headline type, clipped-article cards | Woodcut-style figures with a halftone fill |
| **Lantern-street diorama** | A cutaway shopfront at dusk seen from the street | The street at night with lantern bokeh. The crowd density is the fear level | Lacquered-wood and brass plates, paper lantern tags | Painted wooden peg dolls |

### 13.3 Recipes

**Isometric diorama in canvas 2D** (2:1 dimetric, the usual "pixel isometric"):

```js
const ISO = { tw: 64, th: 32, zh: 32 };                       // tile width/height, px per unit of height
const iso = (x, y, z = 0) => ({ x: (x - y) * ISO.tw / 2, y: (x + y) * ISO.th / 2 - z * ISO.zh });
function poly(ctx, pts, fill, ink, lw = 1.5) {
  ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill(); if (ink) { ctx.lineWidth = lw; ctx.strokeStyle = ink; ctx.lineJoin = 'round'; ctx.stroke(); }
}
// Visible faces: top, +y face (screen left) and +x face (screen right). Light from upper left:
// top = lightest, left = base, right = shadow (ramp from §3: [deep, shadow, base, light, highlight]).
function isoBox(ctx, x, y, z, w, d, h, R, ink) {
  const P = iso;
  poly(ctx, [P(x, y + d, z + h), P(x + w, y + d, z + h), P(x + w, y + d, z), P(x, y + d, z)], R[2], ink);   // left (+y)
  poly(ctx, [P(x + w, y, z + h), P(x + w, y + d, z + h), P(x + w, y + d, z), P(x + w, y, z)], R[1], ink);  // right (+x)
  poly(ctx, [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], R[3], ink);  // top
}
// Draw order: sort by (x + w/2) + (y + d/2) + z*0.01 ascending (back to front). Split long objects
// (walls, counters) into unit segments so the sort holds. Cutaway: back walls (x = 0, y = 0) at
// full height; front walls only a low skirting; draw each wall's TOP as a separate light strip so
// its thickness reads (the "diorama" cue). Contact shadows (§4) go on the floor before objects.
```

**Isometric diorama in 3D renderer** (when the brief needs real depth or a moving camera):

```js
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
const view = 16, aspect = innerWidth / innerHeight;
const cam = new THREE.OrthographicCamera(-view * aspect / 2, view * aspect / 2, view / 2, -view / 2, 0.1, 500);
cam.position.set(30, 30, 30); cam.lookAt(0, 0, 0);            // equal angles to all three axes = true isometric
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(window.devicePixelRatio || 1); renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const key = new THREE.DirectionalLight(0xfff1d6, 2.0); key.position.set(-10, 20, 8); key.castShadow = true;
const sky = new THREE.HemisphereLight(0xd8e6ff, 0x8a6a50, 0.8);          // cool sky fill, warm floor bounce
const cabinet = new THREE.Mesh(new RoundedBoxGeometry(1, 1.6, 0.8, 3, 0.06),  // bevels catch light = toy look
  new THREE.MeshLambertMaterial({ color: '#2f8f83' }));
cabinet.castShadow = cabinet.receiveShadow = true;
// Cut-out character: a canvas-drawn standee (die-cut recipe below) on a plane facing the camera's azimuth.
const tex = new THREE.CanvasTexture(standeeCanvas); tex.colorSpace = THREE.SRGBColorSpace;
const standee = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.6),
  new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.5 }));
standee.rotation.y = Math.PI / 4;
// Background graphic plane: render the scene with renderer.setClearAlpha(0) over a CSS/canvas
// halftone layer, so the state colourway can change without touching the 3D scene.
```

**Halftone and pop pattern** (bake per state colourway at resize, then drift slowly or swap):

```js
function halftone(w, h, { ink, paper, cell = 14, angle = Math.PI / 4, value = () => 0.5 }) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const brush = canvas.getContext('2d');
  brush.fillStyle = paper;
  brush.fillRect(0, 0, w, h);
  brush.fillStyle = ink;

  const size = Math.ceil(Math.hypot(w, h) / (2 * cell)) + 1;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const columns = 2 * size + 1;
  for (let index = 0; index < columns ** 2; index++) {
    const column = index % columns - size;
    const row = Math.floor(index / columns) - size;
    const x = w / 2 + cell * (column * cos - row * sin);
    const y = h / 2 + cell * (column * sin + row * cos);
    if (x < -cell || y < -cell || x > w + cell || y > h + cell) continue;
    const coverage = Math.min(1, Math.max(0, value(x, y)));
    const radius = cell * Math.sqrt(coverage / 2);
    if (radius <= 0.35) continue;
    brush.beginPath();
    brush.arc(x, y, radius, 0, 2 * Math.PI);
    brush.fill();
  }
  return canvas;
}
```

**Guilloche rosette** (banknote engraving; closed hypotrochoid curves):

```js
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
// R, r integers; the curve closes after t = 2π · r / gcd(R, r). Several copies with d stepped give a woven band.
// Defaults draw a 14-lobe rosette ring; keep r / gcd(R, r) small (1–3) or the curve fills into a disc.
function guilloche(ctx, cx, cy, { R = 120, r = 8, d = 34, lines = 12, step = 1.8, color = '#2f6b5e', width = 0.7 } = {}) {
  const tMax = 2 * Math.PI * r / gcd(R, r), k = (R - r) / r, n = Math.ceil(tMax * 40 * (1 + k));
  ctx.strokeStyle = color; ctx.lineWidth = width;
  for (let i = 0; i < lines; i++) {
    const dd = d + i * step; ctx.beginPath();
    for (let j = 0; j <= n; j++) {
      const t = (j / n) * tMax;
      const x = cx + (R - r) * Math.cos(t) + dd * Math.cos(k * t), y = cy + (R - r) * Math.sin(t) - dd * Math.sin(k * t);
      j ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
}
```

**Die-cut sticker or cut-paper border** for characters and props (bake once per pose):

```js
function dieCut(src, { border = 4, outline = 1.5, paper = '#fffaf0', ink = '#1f2a44', shadow = '#1f2a4440' } = {}) {
  const pad = Math.ceil(border + outline + 6), c = document.createElement('canvas');
  c.width = src.width + pad * 2; c.height = src.height + pad * 2; const g = c.getContext('2d');
  const stamp = (rad, color, dx = 0, dy = 0) => {          // dilate the silhouette by stamping it in a ring
    const t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const tg = t.getContext('2d');
    for (let a = 0; a < 24; a++) { const an = (a / 24) * Math.PI * 2; tg.drawImage(src, pad + dx + Math.cos(an) * rad, pad + dy + Math.sin(an) * rad); }
    tg.globalCompositeOperation = 'source-in'; tg.fillStyle = color; tg.fillRect(0, 0, t.width, t.height); g.drawImage(t, 0, 0);
  };
  stamp(border + outline, shadow, 3, 4);                   // soft offset shadow
  stamp(border + outline, ink);                            // thin dark outline
  stamp(border, paper);                                    // the white paper edge
  g.drawImage(src, pad, pad); return c;
}
```

**Comic-panel UI skin in CSS** (generic technique; pick your own palette and angle language
from the concept):

```css
:root { --ui-ink: #1d2b4f; --ui-paper: #fbf3e2; --ui-accent: #f2c230; }
.panel { background: var(--paper-tex, none) var(--ui-paper); border: 3px solid var(--ui-ink); border-radius: 6px;
         box-shadow: 5px 5px 0 var(--ui-ink); }                              /* hard offset shadow, no blur */
.tab   { display: inline-block; background: var(--ui-ink); color: var(--ui-paper); padding: 2px 14px;
         transform: skewX(-12deg); font-weight: 800; }
.tab > span { display: inline-block; transform: skewX(12deg); }                 /* unskew the label */
.btn   { background: var(--ui-accent); border: 3px solid var(--ui-ink); box-shadow: 0 4px 0 var(--ui-ink);
         transition: transform 80ms, box-shadow 80ms; }
.btn:active { transform: translateY(4px); box-shadow: 0 0 0 var(--ui-ink); }    /* the press travels */
.key   { font: 700 11px/1 ui-monospace, monospace; border: 2px solid var(--ui-ink); border-bottom-width: 4px;
         border-radius: 4px; padding: 1px 5px; }                                 /* keycap hint */
```

**Speech bubble with portrait and name tag** (the timing matters as much as the shape):

```js
function speech(ctx, { x, y, w, h, tail, ink, paper, portrait, name }) {   // tail = {x, y} of the speaker's head
  ctx.save(); ctx.lineWidth = 3; ctx.strokeStyle = ink; ctx.fillStyle = paper;
  const p = new Path2D(); p.roundRect(x, y, w, h, 10);
  const tx = Math.min(x + w - 24, Math.max(x + 24, tail.x));
  p.moveTo(tx - 10, y + h); p.lineTo(tail.x, tail.y); p.lineTo(tx + 10, y + h);
  ctx.translate(4, 4); ctx.fillStyle = ink; ctx.fill(p); ctx.translate(-4, -4);   // hard shadow
  ctx.fillStyle = paper; ctx.fill(p); ctx.stroke(p);
  ctx.fillRect(tx - 8.5, y + h - 2.5, 17, 5);                                    // hide the rect edge across the tail base
  const r = h * 0.32, px = x + r + 10, py = y + h / 2;                           // portrait disc at the left
  ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.save(); ctx.clip(); ctx.drawImage(portrait, px - r, py - r, 2 * r, 2 * r); ctx.restore(); ctx.stroke();
  ctx.restore();
  // Name tag: a small ink tab above the bubble's top-left with the name in paper colour.
  // Text: start at px + r + 12. Timing: pop in scale 0.6→1 with easeOutBack over 180 ms; reveal text at
  // 30–45 chars/s; hold max(1.2 s, 60 ms × chars) after the reveal; one bubble per speaker at a time.
}
```

`Path2D.roundRect` is recent. If a target browser lacks it, build the rounded rectangle with
`arcTo`.

**Ceremony moment** (the structure, for any key check or reveal):

| Beat | Duration (*house*) | What happens |
|---|---|---|
| Hush | 150–250 ms | The world dims through the light map (§4), the background switches to its tension colourway, and the camera pushes in |
| Build-up | 400–900 ms | The object of chance or judgement appears big (dice shaking, a ledger page turning, a stamp hovering), with the odds or difficulty shown large |
| Reveal | 80–150 ms | A snap: overshoot (easeOutBack), a flash for 1–2 frames, a sound |
| Result | 600–1200 ms | The outcome in the role colour, a short line of text, and characters reacting in the world |
| Release | 200–300 ms | Back to the play view, with the consequence visible in the world (coins move, the crowd grows) |

Always skippable after the first time, and never longer than about 2.5 s in total.

---

## 14. Performance budget and crispness

- **Backing store = CSS size × devicePixelRatio**, and you draw with a transform. Never let CSS
  stretch a fixed-size canvas (`width: 100%` plus `object-fit` on a 1280-wide canvas), because
  that is guaranteed blur on every 2×–3× screen. The canvas optimization guide shows the
  standard DPR setup and also recommends layered canvases, offscreen pre-rendering, integer
  coordinates, `alpha: false` when opaque, and avoiding `shadowBlur`.
- **Check the backing store on the actual phone viewport.** The fixed phone shot is 390 × 844
  CSS px at DPR 3. A 2× stage yields an A1 ratio of 0.667, below the review's 0.95 floor.
  Keep the main stage sharp. Reduce the resolution of fog, bloom or shadow buffers and
  reduce work in offscreen layers, geometry and texture sampling.
- **Layers by update rate**: a static background (baked once per resize or state change), the
  dynamic middle (characters, props that change), and FX/light. Composite with `drawImage`.
- **Bake expensive things**: noise textures, the light map, blurred far layers, character
  parts that do not change per frame (cache per archetype and pose bucket).
- **Budget** (*house*): ≤ 4 ms per frame of canvas drawing at 1600×900 @2× on the dev machine,
  measured with `performance.now()` around the draw. No allocation of gradients or paths in
  the hot loop for static things. `getImageData` only at bake time.

```js
// Crisp, aspect-filling stage: world units are fixed (e.g. 1280 wide); the canvas fills its box.
function fitStage(canvas, ctx, worldW, worldH) {   // ctx = canvas.getContext('2d', { alpha: false }), created once
  const dpr = window.devicePixelRatio || 1;
  const r = canvas.getBoundingClientRect();
  canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
  const s = Math.max(r.width / worldW, r.height / worldH);            // COVER the box: extend the world, never letterbox
  const ox = (r.width - worldW * s) / 2, oy = (r.height - worldH * s) / 2;
  ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);
  return { dpr, s, ox, oy };                                     // the world must be drawn past its nominal edges
}
// Refit (and rebake size-dependent layers) whenever the stage box changes.
const watchStage = (canvas, onFit) => new ResizeObserver(() => onFit()).observe(canvas);
```

With "cover", parts of the world rect fall outside the box at extreme aspects. Compose a
portrait view around the current actor and target. Keep them visible together at input and
through impact, with set dressing extending to the viewport edges. Project hotspots through
the same camera and test the outcome with the real HUD and both locales.

---

## 15. Worked example: staging a bank lobby

**Crisp and full frame**
- Replace the fixed canvas with `fitStage` (§14): the backing store follows the CSS box × DPR
  and the world is drawn with a uniform transform. Remove `object-fit` and the radial
  backdrop. Extend the room past the nominal 1280×440 (ceiling with beams, more floor and
  wall) so the stage fills any aspect.
- Re-layout the frame: stage ≥ 62% of viewport height on desktop. Move the decision card onto a
  counter-height band designed as part of the world (§12), sized to content.
- Draw the teller behind the counter. The current customer stands at the counter window, in
  front of the grille, three-quarter to the teller. Put the queue on a curving line toward the
  door with depth (y and scale vary), people facing the counter.
- Evidence: in-page check A1 ≥ 0.95, A2 letterbox share ≈ 0, before→after crops at 100%.

**Value plan and light**
- Make the greyscale thumbnail first: dark-mid dominant (the dusk room), with the counter, the
  current customer and the vault coins in the light group, and window highs as a secondary
  accent.
- Implement `shadeShape` for every major object, plus contact shadows and corner AO.
- Replace `nightVeil` with the light map (§4). Lamps light the counter and the queue; windows
  go dark blue; lamp shades and lit windows stay emissive.
- Evidence: check A3 (L spread ≥ 0.55, dominant group ≥ 45%), check A7 (night chroma ratio ≥ 0.4), and the squint view.

**Materials and texture**
- Generate ramps from the `art.md` base colours with `ramp()`. Shift the rug off the danger hue
  (toward a deep teal or desaturated wine) or move red out of the danger role.
- Bake textures: plaster with lamp falloff, planks with grain and staggered ends, marble veins,
  brushed brass with banded highlights and dark reflections on the grille and vault door, and
  coins with a rim highlight.
- Give the vault a real round door (seen three-quarter, with its thickness, bolts and hinge)
  as the brightest metal in the scene. Jitter every repeated element and add prop clusters on
  the counter (ledger, inkwell, bell, stamp, nameplate).
- Evidence: check A5 and A6, plus 100% crops of the counter and the vault against the
  references.

**Characters**
- Build the parts kit (§8): 3 body types, 4 head shapes, hands and feet, neck, brows and mouth
  sets, and props by intent (a full purse held in front, an empty bag held high, a scroll
  under the arm). Shade with the ramps, add a rim light, and vary the line weight.
- Run a silhouette sheet (check A11): every archetype distinct at 90 px.

**Motion, effects and UI skin**
- Coins: anticipation, arc, squash and settle, jittered stagger. People: walk with bob and arm
  swing, idle breathing and blinks, reactions (glance at the window when the crowd grows).
  Shake: trauma plus noise.
- Window crowd: larger, closer to the glass, silhouettes with hats and raised arms, and
  parallax. During the run, people press against the door and the light outside flickers.
- UI skin: ledger-paper panels, brass and wood frames, stamp-style buttons, overlays placed in
  reserved bands, and the modal dimming the world with a tinted multiply.
- Evidence: check A8 (idle motion in [0.3%, 25%] across ≥ 3 regions), and the existing text
  overlap check.

---

## 16. Sources

- Relative luminance reference (formula and sRGB linearisation threshold):
  https://www.w3.org/WAI/GL/wiki/Relative_luminance
- Björn Ottosson, *A perceptual color space for image processing* (2020-12-23):
  https://bottosson.github.io/posts/oklab/
- Fractional Brownian motion reference: https://iquilezles.org/articles/fbm/
- Canvas optimization guide:
  https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas
- Browser support for `CanvasRenderingContext2D.filter`:
  https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/filter
- 3D renderer docs, `RoundedBoxGeometry` addon (import path and constructor):
  https://threejs.org/docs/pages/RoundedBoxGeometry.html
- Raymond Schlitter, *Pixelblog 1: Color Palettes*:
  https://www.slynyrd.com/blog/2018/1/10/pixelblog-1-color-palettes
- Tonal organization study (2012):
  https://gurneyjourney.blogspot.com/2012/06/loomiss-scheme-for-tonal-organization.html

Owner-supplied reference (looked at directly; principles only):
the 81 bank-heist reference frames, kept outside this repo (frames 01, 12, 20, 25, 30, 35, 40, 45, 60 and 75 examined, plus the contact
sheet).

Located via search (bibliographic details confirmed from search results; full text not
reread):
- Character silhouette and rim lighting study (2007), DOI 10.1145/1281500.1281666.
- Gamut masking studies:
  https://gurneyjourney.blogspot.com/2011/09/part-3-gamut-masking-method.html
- Stefan Gustavson, *Simplex noise demystified* (2005):
  https://cgvr.cs.uni-bremen.de/teaching/cg_literatur/simplexnoise.pdf
- Feedback in proportion to impact (2012 demonstration).
- Camera shake from decaying noise amplitude (2016 demonstration).
- Easing equations (© 2001, chapter 7 of the cited programming reference):
  https://fox-gieg.com/patches/flash/advice/penner_chapter7_tweening.pdf (third-party host)
- Arthur Wesley Dow, *Composition* (1899; 1914 ninth edition on Project Gutenberg #45410)

Well-known books and talks, cited by author and title:
- Twelve principles of animation (1981)
- Richard Williams, *The Animator's Survival Kit* (2001)
- Composition and figure-proportion studies (1947 and 1943)
- Painting reference on colour and light (2010)
- Framing and composition in sequential art (2010)
- Rendering materials and forms (2014). The light-sequence terminology
  above is the common academic sequence, not a quotation from it.
- Action feedback and screen motion (2013, venue unverified)
- Ken Perlin, *An Image Synthesizer* (1985) and *Improving Noise* (2002).
  The quintic fade attribution is from knowledge.

Unverified, and marked where used: the exact trauma-to-shake mapping in Eiserloh's talk, and
every *house* number in this document (calibrate them on `design/refs/`).
