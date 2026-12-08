# Physical effects v1.0.0

Use these short synthesized cues to confirm a contact, show which way something moved, or distinguish a machine engaging from a vehicle rolling past. The main cues are level-matched in the dry audition. Every cue has three seeded takes. The game renderer chooses the moment and source position from public scene state. It shows the same foot plant, crossing, mechanism or vehicle motion with audio off.

| Pack | Cue | Layered sound | What the player reads on screen |
| --- | --- | --- | --- |
| Foot and material | `gravel-step` | Grit strike, irregular crunch, scattered grains | The planted sole disturbs loose gravel at that tile |
| Foot and material | `crate-setdown` | Corner knock, hollow wood body, settled thump | The crate meets the surface and stays seated |
| Motion and crossing | `air-sweep` | Brief air edge, broad rush, soft decay | The object path shows direction and relative speed |
| Motion and crossing | `line-cross` | Short bright scrape, sliding body, fading friction | The marker changes state exactly as the object crosses it |
| Machine and traffic | `clutch-seat` | Tooth click, pitched vibration, fading ring | The arm seats and the drive indicator changes |
| Machine and traffic | `wheel-pass` | Tyre edge, rolling pulse, dwindling tread | The visible vehicle or edge arrow shows direction and speed |
| Machine and traffic | `yard-wash` | Soft entrance, broad wash, dissolving tail | Background texture has no gameplay meaning or caption |

[Recipes](recipes.mjs) define `contact`, `body` and `tail` as `[offsetMs, durationMs, attackMs, noiseBandHz, resonanceHz, gainDb]`. All offsets start from the visible impact or crossing. A take contains `[noiseSeed, pitchMultiplier, bodyTailLengthMultiplier, levelTrimDb]`. `gainDb` is the per-cue trim applied before the kit. The renderer uses band-shaped seeded noise and two damped partials, with a pulsing body on grit, the clutch and the tyre. It renders stereo PCM at 48 kHz. The play adapter rotates take indexes 0, 1, 2 per cue and suppresses duplicate starts of the same cue within 70 ms. This affects playback only. Use the same `captionFor` call even when the sound is skipped.

## Space and reduced sound

- Project pan relative to the camera from −1 at the left edge to +1 at the right edge. Equal-power gains are `cos((1 + p)π/4)` and `sin((1 + p)π/4)`, with `p = pan × 0.9 × (1 − 0.45 × metres/16)`. Distance uses scene metres, clamped at 16. Set `mono: true` to centre both channels at equal power.
- Distance loss in dB is piecewise linear through `(0 m, 0)`, `(1 m, 0)`, `(4 m, −6)`, `(8 m, −12)` and `(16 m, −20)`. Cover uses `occlusion` between 0 and 1. At 0, 0.5 and 1 the losses are 0, −3 and −9 dB, with low-pass cutoffs of 11,000, 2,500 and 850 Hz. Interpolate between these points and divide the cutoff by `1 + metres/32`.
- A moving source can supply `endPan`, `endDistance` and `endOcclusion` from the visible post-impact path. The pan stays at its starting point for the first 24% of the cue and moves to its endpoint by 58%. Gain and filter coefficients interpolate across the whole cue. Set `speed` from 0 to 1 using the game's public speed range. Faster cues have a higher pitch and a shorter body and tail. `direction` and the displayed speed class come from the same visible movement. For example, `captionFor('wheel-pass', { locale: 'zh-CN', direction: 'right', speed: 0.8 })` yields `车辆驶过 · 向右 · 快速`.
- Reduced audio keeps the contact and short body, lowers the level, caps the cutoff at 2.4 kHz, removes the pulsing body and tail, and suppresses `yard-wash`. Use this alternative wherever a motor, horn-like sound or repeated impacts would be intrusive. Mute suppresses the sounds and preserves the same captions and scene cues. A pulse or lamp can still show the machine engaging when sound and motion are both reduced.

## Import into a game

Copy `recipes.mjs` and `physical-sfx.mjs` to `game/audio/physical-sfx/` together. Use the game's already-staged `GAAudio` kit and one audio instance. Load the kit script before the view module. The extension adds no files to the fetch or decode path. Map only cues that fit the game, and list their action or event, trigger, `sfx` or `amb` bus, localized caption key and visual equivalent in `design/audio.md`. The cue-specific records in `recipes.mjs` include both base captions. Games may localize the returned `audio.physical.<id>` key in their own tables.

```js
import { captionFor, createPhysicalSfx } from './audio/physical-sfx/physical-sfx.mjs';

const audio = GAAudio.create({ storageKey: 'ga-my-game-audio' });
const physical = createPhysicalSfx(audio);
audio.bindUnlock(document, () => audio.ambience('room')); // Omit the bed on a quiet stage.

// In the real input handler, acknowledge the action before painting its outcome.
// audio.play('tick');

// Call from the view on the frame that shows the already resolved crossing.
function showCrossing(event, settings, view) {
  view.showCrossingMark(event);
  if (settings.captions) {
    const cue = captionFor('line-cross', { ...event, locale: settings.locale });
    view.showSoundCaption(cue);
  }
  physical.play('line-cross', { ...event, mono: settings.mono });
}
```

Pass the visible position and normalized motion data as `event`. Commit rules and legality synchronously in the game's existing action handler. Stamp each impact once in the view, including when several simulation ticks render together. Clear pending view impacts on reset or restore, and rebuild the view from the current state. Do not use sound readiness, playback completion or take selection to gate decisions. Caption independently of the audio return value and keep it readable for at least 1.5 s or longer as the localized string needs. For rapid repeats, update the visible event immediately and coalesce identical live announcements without removing the on-screen changes.

The kit's ordinary input tick can acknowledge the first trusted action while audio unlocks. A physical cue whose impact happened before the context ran is skipped. The player still sees the impact and its caption at the scheduled frame. If a device has no Web Audio support or refuses to resume, use that same view path. Call `physical.play('yard-wash', position)` only for occasional visible background activity. It routes to `amb` and receives the kit's existing ceremony and voice ducking. Main effects go to `sfx`. Use the kit's standard settings and keep the bed low enough that ordinary contacts stay legible. Ordinary contacts leave the shared ceremony duck envelope alone.

## Replay and review

Install the [Python tools](../../../../py/README.md#setup-and-tests) and run from the checkout root.

```sh
python -m ga_harness.audio.physical_audition --out .ga-tmp/physical-sfx-audition
```

The export is an 18.97 s, 48 kHz stereo audition with all 21 takes, mirrored passes, a far pass, an occluded pass and a reduced mono pass. `timeline.json` gives exact start times, variants, scene values and captions. The audition measures the dry output; browser and device reviews use the full game mix. Keep the export local.

After integration, replay a fresh seeded opening through the first meaningful contact, repeat that cue several times and finish the run. Replay the same decisions with mute, reduced, mono and unavailable audio. Match action IDs, outcomes and visible consequences. Run the existing audio probe for trusted unlock, first-input latency, mute proof and the 60 s destination mix. For physical cues, record the actual visible contact timestamp alongside audio scheduling and captured output onset. Use the ceremony probe for genuine ceremony cues, which have their own IDs. [Probe commands and thresholds](../../references/automated-checks.md).

Listen at the same device volume on headphones and a phone speaker. Record device, OS, browser, route and sequence, then note whether the material is recognizable, the directions differ, the contact lands on the visible frame, and the cue remains clear under music. Try `Safari` on desktop and a real phone with the ringer both on and off, after backgrounding and after mute toggles. Compare normal and reduced modes and note any audible fatigue on repeats. [Platform notes](../../references/web-audio-platform.md).

See [Sources and licence](SOURCES.md) for the import ledger and reference versions.
