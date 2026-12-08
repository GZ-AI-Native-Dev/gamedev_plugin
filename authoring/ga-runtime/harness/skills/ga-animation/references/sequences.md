# Staged sequences

Stage a result at the affected object, then let the camera lead the eye from the cause to the
world consequence. If a ceremony follows a rule commit, put an immediate cue at input time and
stage the reaction around a contact the player can see. Author a clear final pose for winning,
failing and interrupted outcomes. Dialogue uses H2's portrait bubble and locale keys. When the
rules award anything or reveal an opponent's state, the rules decide what is visible and when.

| Time | Camera | Character and object | VFX | Audio |
| ---: | --- | --- | --- | --- |
| 0 ms | Gameplay view framing the sluice | Hand braces as the latch index changes. | Short contact edge | Press cue |
| 40 ms | Start a local push toward the handle | Operator pulls and a nearby watcher turns. | Hold waterline until the mechanism moves | Movement layer |
| 112 ms | Subject and contact inside safe frame | Sluice seats, reaction begins | Water burst and ripple at gate | Gate contact and water cue together |
| 304 ms | Ease back to playable framing | Character plants and the waterline stays readable. | Ripple decays | Clear next cue in the mix |
| 520 ms | Gameplay framing restored | Final prop pose, controls aligned | Transients clear | Stop or release sequence-owned voices |

Use continuous tracks for camera, pose and light, and one-shot cues for sound and emissions.
For a portrait cut-in, protect the actionable part of the world and focus order. Put a 2–3 s
optional hold after the playable decision. Let the next action or explicit skip settle it.
Time sound from the event that defines visual contact. A skipped cue should never start later.
Clear or fade sequence-owned sound along with VFX on cancellation. Localise skip labels.
After restore, restart and scene unload, release timeline state, restore camera and overlays,
and ensure warmed audio is safe to resume after the next gesture.

For a rendered video cut-in, prove the branch and exit with placeholder frames first, then
review one generated segment before batching. Verify the costume, held prop and final frame
against the approved scene. On skip or load failure, present the same final frame and retain
the same branch. Keep essential dialogue on the localized subtitle track.

## Reduced motion

Use the system media query at startup and respond to live changes. Offer a persisted in-game
reduction setting where appropriate and combine it with the system preference. Listen to
`matchMedia('(prefers-reduced-motion: reduce)')` for JS and use the media query for CSS
driven accents. [web accessibility technique C39](https://www.w3.org/WAI/WCAG22/Techniques/css/C39)

| Sequence element | Alternative |
| --- | --- |
| Pan, shake, zoom and parallax | Keep gameplay framing and direct attention with an anchored outline. |
| Flying reward, broad wipe or sweeping effect | Set the prop and final reference mark immediately. A local opacity fade can work where the snapshot still reads in both settings. |
| Idle motion and decorative trails | Hold a visibly occupied pose and keep existing world landmarks. |
| Required traversal | Move directly to the committed position in a turn-based scene, or retain essential position and aim cues in realtime. |
| Contact | Keep a distinct static result or pose alongside the sound. |
| Mid-sequence preference switch | Finish or replace the current ceremony immediately. Keep rules state, input and the new result intact. |

A fixed visual map from event to result makes reduced motion reliable even during overlapping
impacts. On reset or skip, set every transient to rest in one `finish` path. Test skipping just
before contact, after contact, and while opening the pause/settings menu. Compare the same
seed and actions in both modes and confirm the next legal action works.
