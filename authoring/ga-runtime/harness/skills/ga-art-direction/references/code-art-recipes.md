# Nine code-reachable looks

Code reliably reaches the rendering rules of a beautiful scene: palette, light, fog, composition and
UI area. Figurative characters and intricate buildings often need assets modelled in an external 3D editor. Choose or combine these
optional starting points according to the activity and medium. Numbers marked *start* are starting thresholds
not yet calibrated on healthy samples; calibrate both sides (the best reference must not trip,
a known-bad frame must) before turning one into a gate.

Choose one observable trait from each work you study. In published design notes, describe
the genre and rendering mechanism. Keep the title, version and exact frame in local review notes. Design the new game's silhouettes, camera, interface and level layouts
around its own activity.

## Rendering recipes

### 1. Warm-fog low poly

≤7 main colours in ≤2 hue families; no pure white or black (*start* L* 3–97); fog colour = sky at the horizon (*start* ΔE < 8); two-colour vertical gradient background; hemisphere + **tinted** ambient + one shadowing sun; flat shading with visible facet contrast; constant small motion.

Reference: The Aviator’s tinted low-poly lighting.

### 2. Atmospheric landscape

Warm sun ~1.0–1.5, blue sky fill ~0.2, warm bounce ~0.3 opposite the sun; albedo ~0.2; exponential fog warmer toward the sun; far hills brighter, bluer, less saturated; horizon at or below the upper third with a leading line; UI < 3% (*start*).

Reference: Slow Roads’ atmospheric depth.

### 3. One palette texture

Every colour from one small palette texture or ≤5 colour masks; change mood by swapping palettes, not relighting; grey-scale shows three value bands (*start* ≥10% each); one sun, lifted shadows, light fog.

Reference: Dorfromantik’s unified palette.

### 4. Low-res pixelated 3D

Render to a low-res target (e.g. 320×180), nearest-neighbour upscale, no anti-aliasing; optional colour quantisation; soft outlines; integer pixel size, no half-pixel blur.

Reference: A Short Hike’s low-resolution scene rendering.

### 5. 1-bit dither + outline

Exactly two colours (ink + paper allowed); continuous outlines on every subject; dither only on gradients; dither pattern stable while the camera moves.

Reference: Return of the Obra Dinn’s stable two-colour dithering.

### 6. Line art and flat fill

Thin, tunable outlines (not always black); soft flat fills with almost no shading; sparse detail with deliberate landmarks; low value variance inside each fill.

Reference: Sable’s thin outlines and flat shading.

### 7. Floating miniature world

Orthographic or isometric camera; a small world in negative space, no horizon; muted background, saturated subject; soft AO and contact shadows; dense small variation in a small area; graphic, wordless UI.

Reference: Townscaper’s miniature world framed against open space.

### 8. Abstract diagram

Pure 2D vector, no lighting or texture; 0°/45°/90° lines; one plain background; each line colour maps to one icon shape.

Reference: Mini Metro’s route geometry and icon shapes.

### 9. Dark field, point lights

Near-black areas can isolate a focal action; a few coloured point lights frame the composition; emissive accents ignore light and fog; brightest area at the player or the goal (*start* 10–35% lit).

Reference: Underrun’s isolated pools of point light.

## Example fits by genre
- Management: 7; alternates 3, 8. Investigation or courtroom: 5; alternates 9, 6.
- Cards: 8; alternates 6, 3. Building: 7; alternate 3. Action: 1; alternates 4, 9.
- Exploration: 2; alternates 6, 1.

## Traits to try where they fit
1. Colour has one source (palette texture, colour masks or a fixed table); no object brings its own random colour.
2. Value first, hue second: check the palette in grey-scale.
3. Fog and sky are the same colour, so the world never shows its edge.
4. Simple light, but tinted: warm sun, cool fill, warm bounce; ambient is never neutral grey.
5. Few object kinds, many instances, one focal point.
6. Subtraction: remove systems and detail until the read is clear.
7. Composition before props: low horizon plus a leading line, or a small world in negative space.
8. UI almost absent or drawn as part of the scene.
9. Everything moves a little: grass, leaves, water, cloth.

## Common failures in agent-made web games
1. UI or foreground panels cover faces, tools or results.
2. Unresolved values and palette: generic silhouettes, no focal point.
3. One hue everywhere, or all values crowded into the mid-tones.
4. Engine defaults: saturated blue sky, saturated green grass, pure white highlights, neutral ambient, fog that does not match the sky.
5. Rewarding "fully procedural" by itself; procedural is a means, the rules above make it beautiful.
6. Trying to draw cute figurative characters and houses in code; choose a recipe that hides form.
7. Too few, too sparse props, or decoration everywhere.
