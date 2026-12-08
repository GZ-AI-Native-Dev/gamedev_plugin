# Art review rubric

The rubric used by `ga-art-review`, and by `ga-art-polish` for its own self-rating. It has
three parts:

- ten dimensions, each with 1–5 level descriptors concrete enough that two reviewers land on
  the same number;
- the definition of a flagship-level defect;
- the comparison procedure against the reference board.

The techniques it refers to are in `harness/skills/ga-art-direction/references/code-art-craft.md`
("the handbook"); section numbers below point there.

---

## 1. Levels: what each number means

The same scale applies to every dimension. Always compare against the **reference board**, never
against the previous round.

| Level | Name | Meaning |
|---|---|---|
| 1 | Placeholder | Temporary primitives, incomplete art layers or visible rendering defects dominate the scene. |
| 2 | Prototype | The visual intent is apparent while core scene elements still need final treatment. |
| 3 | Competent | The scene is consistent and legible. The focal point and defining visual traits are only partly readable at thumbnail size. |
| 4 | Professional | Holds up next to the reference at thumbnail size. The gaps only show at 100% crops or over long play. |
| 5 | Flagship | At 100% crops, indistinguishable in finish from the reference. Choices are deliberate and consistent everywhere. |

**How to score a dimension**: read the descriptors from level 2 upward. The score is the highest
level whose **every** criterion is met by **every** shot where the dimension is visible. The
first unmet criterion decides, and you write that criterion down with the shot that fails it.
This "weakest shot, first failed criterion" rule is what makes two reviewers agree: they argue
about one named criterion on one named shot, not about overall impressions.

---

## 2. Dimensions and level descriptors

### 2.1 Silhouette (shape language, character and object design)

| Level | All of these hold |
|---|---|
| 2 | Characters and key objects are recognisable as what they are. They are not geometric placeholders (lollipop heads, rectangles, circles standing in). |
| 3 | Every character kind can be told apart from its **filled black silhouette** at play size, because it differs in at least two of: height, width, head or hat shape, prop, pose. Characters have a neck, hands and feet. No two kinds share one body template recoloured. Key objects (the counter, the vault, the main props) have a distinctive outline. |
| 4 | The shape language matches the `art.md` intent (for example, round = friendly, angular = threat) and is consistent across characters, props and UI. Poses are not frontal or symmetric. There is a line of action, weight on one leg, and a head tilt. Expressions (brows, eyes, mouth) change with state. Line weight follows a hierarchy (§6). |
| 5 | Silhouettes are iconic: a stranger can name each archetype from the silhouette sheet alone. Proportions are consistent across the cast. The cast looks designed as a set, at the same level as the reference's characters. |

Checks: the silhouette sheet (§5.4) and automated check A11.

### 2.2 Material

| Level | All of these hold |
|---|---|
| 2 | Each surface has its own colour, and there is some variation (not single flat fills everywhere). |
| 3 | Each main material is identifiable without context: wood reads as wood, metal as metal, stone as stone, cloth as cloth. Large surfaces have texture at ≥ 2 scales (§5). Repeated elements are not mechanically identical. |
| 4 | Highlights are material-specific: banded and high-contrast on metal, broad and soft on stone, along the grain on wood. There is wear where hands and feet go. No visible tiling or exact periodicity. The texture amplitude is restrained (it never reads as noise or dirt). |
| 5 | At 100%, the material rendering matches the reference: the micro-detail at focal points is convincing, and material transitions (edges, seams, joints) are resolved. |

Checks: 100% crops of the focal material and of the largest surface, and check A10 (repetition).

### 2.3 Lighting (and value structure)

| Level | All of these hold |
|---|---|
| 2 | There is a light idea (lamps, windows, a time of day) visible somewhere in the frame. |
| 3 | One key light direction is applied consistently. Objects have a form shadow, and everything standing on a surface has a contact or cast shadow. Shadows are hue-shifted, not grey or black at an alpha. The **greyscale** frame has a real dark and a real light (check A3: spread ≥ 0.55). |
| 4 | There is a clear value plan: in the **squint** view, the focal point is the strongest contrast, and the frame resolves into 2–4 value groups with one dominant (check A3 dominant ≥ 0.45; check A4). There is rim light on characters, ambient occlusion in corners and at contacts, and light pools that actually light the surfaces under them. Dim and night states keep contrast in the lit areas (check A7). |
| 5 | The lighting creates mood the way the reference does. Secondary bounce, emissive sources, atmosphere and light colour all come from one design, and the lighting still reads at thumbnail size. |

Checks: the greyscale and squint views (§5.3) and checks A3, A4, A7.

### 2.4 Animation

| Level | All of these hold |
|---|---|
| 2 | Things that change state move, rather than popping. |
| 3 | Movement has authored timing. On a walk the support changes visibly as weight shifts. A sliding tabletop piece, stepped cel or held stop-motion pose still reads as deliberate when contact and the path stay clear. Something is alive at idle: breathing, blinking, ambient motion (check A8 lower bound). There are no unintended pops, jitter or frame-rate dependent changes in speed. |
| 4 | Anticipation and settle on the main actions. Follow-through on secondary parts (hair, coat, bags). Thrown objects travel on arcs. The timing matches the weight (light vs heavy). Characters react to events (they look, flinch, cheer). |
| 5 | Motion carries personality: archetypes move differently. Event choreography is staged (one big thing at a time) and matches the reference's polish. |

Checks: a 3–5 s idle capture and the same during an event, scrubbed frame by frame (§5.5);
check A8.

### 2.5 Effects (VFX and feedback)

| Level | All of these hold |
|---|---|
| 2 | Important events have some visual feedback. |
| 3 | Effects have anticipation → impact → dissipation phases. Particles fade and shrink rather than vanishing. Effects don't hide the play or the focal point, and there is no cheap additive glow over light backgrounds. |
| 4 | Feedback is sized to importance (a deposit is small, a bank run is big). Screen shake is noise-based and decays. Effects share the palette and the light. Events are telegraphed visually before text explains them. |
| 5 | The effects are a signature: memorable, readable, and as polished as the reference's. |

Checks: the event frames from the shot set, plus your own play captures of the biggest events.

### 2.6 Composition (framing, focal hierarchy, density)

| Level | All of these hold |
|---|---|
| 2 | The play area is visible and not clipped. |
| 3 | Nothing outside the game is visible: no letterbox bars, no void, no browser background (check A2). The stage is not squeezed: on desktop the world takes ≥ 60% of the viewport height, or the layout clearly justifies otherwise. There are no tangents between major shapes. The canvas is crisp (check A1 ≥ 0.95). |
| 4 | A single focal point per state, where contrast, saturation, edge sharpness and detail converge (check A4). Foreground, middle and background planes overlap. Detail density is graded: high at the focus, calm (but not empty) elsewhere. Groups are varied, not lined up in rows. |
| 5 | Each key state is framed as deliberately as a key-art illustration. The composition guides the eye through the decision, at the level of the reference. |

Checks: the thumbnail and flip views (§5.2), and checks A1, A2, A4.

### 2.7 Palette (colour harmony)

| Level | All of these hold |
|---|---|
| 2 | Colours come from a stated palette, and there are no clashing primaries. |
| 3 | Every colour belongs to the `art.md` palette ramps (check A5: off-palette ≤ 5%). Role colours are unique: the danger colour is used only for danger. Shadows and lights shift in hue, not only in value. |
| 4 | There is a saturation hierarchy, with the highest chroma at the focus and on signals and calm large areas (check A6). Gamut is limited, so everything reads as one light condition. Day, night and event states each have a designed palette, not a filter. |
| 5 | Colour is a signature, recognisable from a blurred thumbnail and as considered as the reference's. |

Checks: the colour-only view (heavy blur), and checks A5, A6, A7.

### 2.8 UI integration

| Level | All of these hold |
|---|---|
| 2 | The UI is legible and doesn't overlap itself (the existing text-overlap check). |
| 3 | The UI uses the world palette and fonts chosen in `art.md`. No panel is more than half empty in its typical state (check A9). Overlays never cover the focal point during play. Controls look pressable and have hover and press states. |
| 4 | The UI is built from the world's materials (paper, brass, wood, enamel and so on), with the same light direction and line weight as the world. State shows in the world first and the HUD repeats it. Transitions are eased and short. |
| 5 | The UI feels like part of the world: you could not swap it for a generic UI kit without the game losing its identity. Its quality matches the reference's. |

Checks: 100% crops at the UI-world boundary, and a narrow-window or phone shot.

### 2.9 Art direction (distinctive, cohesive graphic identity)

The identity is the one concept that ties the frame, the space outside the world, the UI skin,
the characters and the big moments together (handbook §13).

| Level | All of these hold |
|---|---|
| 2 | `design/art.md` names a concept, and at least one layer (world, UI or background) visibly follows it. |
| 3 | All four layers (frame, background, UI skin, character conceit) follow the stated concept. The UI shares the world's palette, line weight and corner or angle language. No layer looks like a default web component or a different product. |
| 4 | **Crop test**: of ten random 10% crops from the shot set, at least 8 are recognisable as this game. Game states change the identity's own colourways and light, not overlays. Characters speak or react in the world (bubbles, portraits, tags). The key moments are staged as ceremonies. |
| 5 | Memorable at a glance: a stranger shown one thumbnail could pick this game out of a lineup of the genre. Apply the game's distinct visual identity consistently across the scene. |

Checks: the crop test (§5.3) and the colour-only and thumbnail views. Compare against the
reference board for strength of identity, not for its specific concept: copying the reference's
concept caps this dimension at 3.

### 2.10 Life (cast, interaction and spatial staging)

| Level | All of these hold |
|---|---|
| 2 | A character is visible and can move or speak, but has no continuous purpose in the place, or the space reads as flat. |
| 3 | Two or more distinguishable characters share a legible layered or 3D space. The player sees an actor react to each sampled verb. Brief, skippable portrait dialogue is anchored to the speaker and NPCs visibly address one another. |
| 4 | During a quiet beat characters pursue visible goals and look toward their work or partners. Different outcomes get different performances, with readable anticipation, impact and recovery. A portrait bubble and the events around it stay legible throughout the camera move in both locales. |
| 5 | Cast, camera and props compose each important moment to the reference's standard. Relationships and stakes come through movement, responses and short exchanges at play speed. Location, actor, action and consequence remain immediately readable under pressure. |

Check a quiet beat, a reciprocal exchange, repeated verbs with different outcomes and both
endings in motion. Cite the limiting clip and time.


---

## 3. Flagship-level defects

**Definition.** A flagship-level defect is any defect that a typical player of the reference
games would notice **within three seconds at normal viewing size** and call cheap, broken,
unreadable or ugly. Equivalently: it would not survive in a screenshot on the reference game's
store page. Each one names the shot file (or your own capture) and, where it helps, the
reference it falls short of.

**Always flagship** (no debate needed; each has an observable test):

| Defect | Test |
|---|---|
| Blurry or upscaled world (canvas backing store smaller than its device pixels) | check A1 < 0.95, or soft edges next to crisp DOM text at 100% |
| Visible area outside the game (letterbox bars, void, browser background) | check A2 > 2%, or visible by eye |
| Placeholder geometry standing in for characters or units (lollipop people, boxes) | silhouette sheet |
| One body template recoloured for different characters | silhouette sheet: masks nearly identical (A11 IoU > 0.85) |
| Unlit flat fills across the world (no form or contact shadows) | greyscale view, and flat-share above the gate |
| A dim or night state that is a translucent veil (grey mud) | check A7 ratio < 0.4 |
| Main actor missing from the stage (for example an unmanned counter in a bank) | read the scene against `design.md` |
| Characters visibly ignore player actions or portrait dialogue appears detached from the cast | replay the affected verb and capture the speaker, target and immediate response |
| UI covering the focal point during normal play, or text overlapping or clipped | A15 and the text overlap check, plus your own normal-size captures of the obscured face, action target or result |
| Panels that are mostly empty | check A9 < 0.5 |
| Obvious tiling, z-fighting, flicker, popping or sliding feet | 100% crops and the frame scrub. A16 measures loss of contact and a discontinuous root inside a shot. |
| Emoji or system glyphs used as art; text baked into images | inspection |
| Incoherent rendering that makes the cast, controls or scene read as disconnected layers | thumbnail and play-size crops. An intentional contrast such as ink figures over washes still needs a shared value, scale and edge plan. |
| No graphic identity: the world, UI and background read as unrelated products (a picture glued onto a web form) | the crop test: fewer than 5 of 10 crops recognisable, or the UI could be swapped for a default kit unnoticed |
| Page errors, missing assets, or placeholder textures | the shot metrics' `errors` field and the network log |

**Usually major, not flagship** (fix them, but alone they don't block a pass): mechanical
repetition that is only visible at 100%; a weak but present idle motion; one prop with an
unclear read; slightly uniform line weight; a toast placement that briefly overlaps a
non-focal area.

**Minor**: small inconsistencies at 100% that a player would not notice in play.

**Worked example (bank-run r00, from the handbook §15).** Flagship: the 2.27× blurry canvas,
the letterbox bars, the lollipop people from one template, unlit flat fills, the night veil, the
unmanned counter, and mostly-empty panels. Major: the red rug near the danger hue, exact-period
wallpaper, the caterpillar coin chain, random-jitter shake. Level ratings at r00: silhouette 1,
material 2, lighting 1, animation 2, effects 2, composition 1, palette 2, UI 2, identity 1 (no
concept ties the layers; against the owner's reference frames in `design/refs/`, the gap is
largest here, as handbook §15 shows).

---

## 4. Severity and counting

- Count **distinct** flagship defects, not instances: the same blur across eight shots is one
  defect. `flagshipDefects` in the round log is that count after the round's fixes.
- A defect that is fixed in some shots but not others is still open.
- If you are unsure whether something is flagship or major, apply the three-second test on the
  thumbnail view with the reference next to it. If it is still unclear, it is major.

---

## 5. Comparison procedure (pairwise against the references)

Use the saved reference frames and raw shots before opening a board page that embeds the
builder's logs. Record scores and defects from the reference comparison and direct play
before reading the chosen visual target or the builder's assessment. Use the frozen target
afterward to locate where camera, staging or finish diverged from the plan. Keep the
reference board as the benchmark for the ratings.

### 5.1 Build the pairs

- For each shot in the latest round, pick the closest reference in `design/refs/` by **kind of
  moment**: wide establishing view, focal close-up, busy event, UI-heavy state, end screen. Each
  key moment must have at least one pair, and a missing reference kind is a reference-board gap
  to report.
- Crop both sides to the same aspect ratio and similar content scale (for example the whole
  stage vs the whole stage, a character vs a character).
- Keep an uncropped game view for composition and UI. A matched crop cannot establish whether
  the actor, target and controls fit together in the real viewport.

### 5.2 Blind A/B

- Put each pair side by side, with left and right decided by a coin flip per pair (a seeded
  random order, recorded). Hide file names.
- For each pair and each of the ten dimensions, record which side is more finished, or
  "can't tell". Then unblind.
- Interpretation: if the game is reliably picked as less finished on a dimension at **thumbnail
  size** (the whole frame scaled to about 320 px wide), that dimension is ≤ 3. If it is only
  picked at 100% crops, ≤ 4. If you genuinely can't tell at 100%, the evidence supports a 5.
- Style differences make full blinding impossible. The point is to judge finish, not to hide
  which is which. Note honestly when the blind failed.

### 5.3 Views to check, per shot

| View | How | What it reveals |
|---|---|---|
| Thumbnail | whole frame at about 320 px wide | first-glance read, focal point, overall harmony (the three-second test) |
| 100% | device pixels, not scaled | crispness, edge quality, texture, small defects |
| 100% crops (about 400×400 device px) | focal point, one character, the busiest material, the UI-world boundary, one frame corner | material, line weight, UI integration, edges of the world |
| Greyscale | luminance only (`?ga_view=grey`, handbook §2, or any image tool) | value plan: is there a real dark and light, and is the focal point the strongest contrast? |
| Squint | greyscale downscaled to 1/16 and back (`?ga_view=squint`) | whether the composition survives as masses |
| Colour-only | heavy blur in colour | palette harmony, saturation hierarchy, role-colour misuse |
| Flip | horizontal mirror | composition balance; mirroring shows imbalances you have stopped seeing |
| Crop test | 10 random crops, each 10% of the frame area, shown without context | identity: is each crop recognisably this game? |

### 5.4 Silhouette sheet

Render every character kind (and the key objects) as a black fill on white, at play size, side
by side. In code: draw each kind on a transparent canvas, then
`globalCompositeOperation = 'source-in'` and fill black (check A11 automates the comparison).
Can someone who hasn't seen the game name or distinguish each kind? Record which pairs are
confusable.

### 5.5 Motion

Open `qa/video/rNN/recording.json` for the round under review, or `qa/video/recording.json`
for an unnumbered capture. Watch the desktop and phone highlights at normal playback speed,
including any recorded loss. The contact sheet indexes moments by clip time. Use the owner
comparison board, when present, to compare how each world frames actions and consequences.
Scrub 3–5 s around idle and the largest event for pops, sliding feet, linear tweens,
unsynchronised parts and effects that end abruptly. Play the action yourself to judge input
latency. Use audio probes and the recording spectrogram to check loudness, silence, clipping
and ceremony timing. The browser automation recording is silent and uses an agent trace. The owner
judges sound by listening. Leave hearing-dependent requirements pending if evidence is absent.

Record a `motionReview` with timestamped evidence and a 1–5 rating in each dimension, using
the levels in §1. Check both devices and cite the moment that limits each score.

| Key | Evidence to look for |
|---|---|
| `motion` | Idle life, readable movement, weight and settle, clear targets while the camera moves. |
| `feel` | The player can connect an action on a world object to its visible result and quickly make the next decision. |
| `ceremonies` | Anticipation, impact and recovery make the stakes clear. Victory and failure read distinctly. |
| `pull` (上头) | The opening provides a reason to act, the stakes build, and the outcome makes another attempt tempting. Name the moment that earns or loses that urge. |

If the needed recording is missing, run `npx ga record <dir> --round N --losing` on the build
under review, or take matching live recordings if the tool omits a beat. An older clip may
show a regression's history. Use current footage or live evidence to judge the current build.
For anything the reviewer could not watch, use `status: "not_assessed"` with the missing
coverage and rate only the dimensions with observable evidence.

### 5.6 Play it

Play for a few minutes and take your own captures at moments the shot set might miss: failure
and ending states, the busiest moment, an empty state and a narrow window in both locales.
During the largest action, check that the physical result is readable before the summary
covers anything. Defects found only in play count the same.

---

## 6. Automated checks: evidence, never the verdict

Use the art-suite results and these review probes to identify specific issues. A13 gates on
frame colourfulness at 75% of the reference board minimum. The report also records the
chromatic-share comparison and A14 detail density as diagnostics.

| ID | Check | Feeds dimension |
|---|---|---|
| A1 | Canvas backing store vs device pixels | Composition (flagship if < 0.95) |
| A2 | Area outside the game | Composition (flagship if > 2%) |
| A3 | Value range and grouping (perceptual lightness L) | Lighting |
| A4 | Focal convergence on the squint grid | Composition, Lighting |
| A5 | Hue families and palette adherence | Palette |
| A6 | Saturation hierarchy | Palette |
| A7 | Lighting-state integrity (day vs night chroma) | Lighting, Palette |
| A8 | Motion present and sane between frames | Animation |
| A9 | Empty-panel share | UI integration (flagship if < 0.5) |
| A10 | Periodic repetition | Material |
| A11 | Silhouette distinctness | Silhouette |
| A12 | Colourfulness (information only) | Palette |
| A13 | Colourfulness vs the board | Palette, Identity |
| A14 | Detail density vs the board (diagnostic) | Material, Composition |
| A15 | Foreground interface over a projected face, actor or live target | UI integration, Composition |
| A16 | Planted contact gap and a root jump within the same shot | Animation, Life |
| A17 | First visible actor pose response after trusted input | Animation, Life |
| — | Flat-area share (existing) | Material, Lighting |
| — | Text overlap (existing) | UI integration |

Calibrate image comparisons against both the reference-board images and a known-ugly
round (for example bank-run r00). Calibrate live staging with a playable baseline and a
single-defect mutation. Record the calibration in the game's `design/art.md`.
Never loosen a threshold to make a round pass. When A9 flags a visibly occupied panel,
save the measured fill and the crop. The machine gate still applies and the reviewer
should record whether the crop shows empty space or the content measurement missed painted art.

Keep acknowledgement, impact and settle separate. A17 can establish that the input
got a visible answer within 300 ms. Judge whether the physical impact and the HUD/audio
reveal arrive in the right order using the clip. In freeze-frame, paper and cel styles,
judge the local action, moving camera or changed pose against a reference of the same
kind. A purposeful hold still needs readable staging and idle life.

---

## 7. Agreement between reviewers

- Two independent reviewers rate separately. A difference of 1 on a dimension: take the lower
  score. A difference of 2 or more: each names the shot and the first unmet criterion, and they
  compare. The lower score stands unless the higher-scoring reviewer can show the criterion is
  met in that shot.
- Flagship-defect lists are merged (union). A defect is dropped only if both agree it fails the
  three-second test.

---

## 8. Verdict and output

`pass` only if all of these hold:

1. No flagship-level defect is open, in the shot set or in your own captures.
2. Every one of the ten dimensions is ≥ 3, and the unweighted mean is ≥ 3.5.
3. The person's literal words are answered. For a brief that asks for "精美 / 很漂亮" (refined,
   beautiful), a typical player of the reference games would call it that at first glance (the
   thumbnail pairs in §5.2 support it).

Tie the verdict to the round and build actually inspected. If required evidence is missing,
name it in the report and keep the verdict failed until review can establish the conditions
above. For a blocking defect, add the viewport, locale, seed or action and clip time as
available, and state the visible result needed to close it. Keep the existing output keys.

`qa/art-review.json` (the CLI gate reads `reviewer`, `builder`, `round`, `verdict`, `summary`;
the extra fields are for the person and the next round):

```json
{
  "reviewer": "model / session id",
  "builder": "builder's id",
  "round": 7,
  "verdict": "fail",
  "ratings": { "silhouette": 3, "material": 3, "lighting": 4, "animation": 3, "effects": 3,
               "composition": 4, "palette": 4, "ui": 3, "identity": 4, "life": 2 },
  "firstFailedCriterion": { "material": "4: no visible tiling (qa/art/r07/s1002-t030-desktop.jpg, floor planks repeat every 160 px)" },
  "defects": [
    { "severity": "flagship", "dimension": "silhouette", "shot": "qa/art/r07/s1001-t010-desktop.jpg",
      "crop": "qa/art/review/r07-crop-queue.png", "reference": "design/refs/03-lobby.jpg",
      "what": "borrower and depositor share one silhouette; only coat colour differs" }
  ],
  "pairs": [ { "shot": "qa/art/r07/s1001-t000-desktop.jpg", "ref": "design/refs/01-wide.jpg", "order": "ref-left",
               "picks": { "lighting": "ref", "composition": "cant-tell" } } ],
  "checks": { "A1": 1.0, "A2": 0.0, "A3": { "spread": 0.71, "dominant": 0.52 }, "A7": 0.62, "A9": 0.71 },
  "motionReview": {
    "status": "assessed",
    "ratings": { "motion": 3, "feel": 3, "ceremonies": 2, "pull": 3 },
    "evidence": [ { "clip": "qa/video/r07/win-phone.webm", "atSeconds": 24.5,
                    "note": "Camera leaves the relay before the result is readable." } ]
  },
  "summary": "two sentences"
}
```
