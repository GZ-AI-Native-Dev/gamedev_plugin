# Music direction

Write the music brief in `design/audio.md` and the linked cue sheet in
`design/music-cues.json` at stage 6. Spot the vertical slice in play. Mark the opening,
first unhurried action, a sustained pressure change and both endings. Decide where the
score makes room for the world, which moment earns the fullest arrangement, and which
immediate sound should cut through it. In fishing, the reel and line carry the warning.
The score can build with visible strain and leave room for the fish breaking the water.

## Brief and reference board

Write the score's emotional arc, core instruments and accent instruments. Specify the
dynamic range, occupied registers and which action sounds need room. Open and audition
real tracks for the private board. Save each artist, link, timestamp or section and one
craft choice in working notes. In published design material, describe the genre, texture,
density, form and the job the cue performs. Mark material under consideration for reuse
and record its source in the asset ledger if it ships.

Example board for a small fishing game:

| Reference and section | What to take for the game |
|---|---|
| Single melodic voice in the opening phrase | Establish it over a spare bed. Give the title a short phrase the player can recognize on return. |
| Wide melodic restatement at the climax | Reserve the widest register and strongest restatement for the catch reveal and ending. |
| Sustained ambient loop | Use a restrained bed for the long wait and leave attacks free for tackle and water sounds. Record the selected asset and licence in the ledger. |

Write and approve one short original motif before arranging the full sheet. For the worked
example, the pitches are D4–A4–F4–E4 over D, with attacks on beats 1, 1-and, 2 and 2-and.
Record the notes, rhythm and phrase boundary as MIDI or a short demo. Mark which motif
fragment survives in each variation and where the cadence resolves or withholds it.
Keep later areas in the same family through related harmony, a consistent instrument palette
and recurring material. Freeze the theme and the transition grid at the vertical slice, then
add arrangements and routes as content milestones introduce new phases.

## Spot the cues

Start with a shared grid for cues that can overlap. Write each cue's trigger, cue ID, tempo,
meter, key or mode, instruments, loop length or one-shot length, motif variation, entry,
exit and foreground sound. Name each public `__GA__.phase()` from
`design/levels.json` and the default score cue for it. Add rows for scoped pressure changes
and the staged ceremonies in that phase. A cue can serve several phases if it fits each one.

| State / trigger | Example cue ID | Tempo, meter and key | Arrangement and exit |
|---|---|---|---|
| Title after sound unlock | `title` | 120 BPM · 4/4 · D minor | Triangle lead introduces the four-note theme over a quiet pad. Next bar to menu. |
| Menu | `menu` | 120 BPM · 4/4 · D minor | Soft pluck uses only D–A. Leave space for navigation cues. |
| Explore / public phase `water` | `explore` | 120 BPM · 4/4 · D minor | Pad and muted pluck, long gaps around the motif. Let water and reel define the place. |
| Tension / public phase `strike` | `tension` | 120 BPM · 4/4 · D minor | A soft bass and pulse enter. Repeat the opening fifth in shorter notes as the player reacts. |
| Crisis / public phase `run` | `crisis` | 120 BPM · 4/4 · D minor | Raise the motif an octave, add the full pulse and leave room for the strain warning. |
| Ceremony / catch or broken line in `run` | `landed`, `line-broke` | Free one-shot · pitches from D minor | Land the accent on the splash or the snap. Use a resolving lift for the catch, a falling tail for the break. Duck the bed. |
| Win | `win` | 120 BPM · 4/4 · D minor | Widen the voicing and resolve to high D. Enter on the next bar, under the tail of the reveal. |
| Loss | `loss` | 120 BPM · 4/4 · D minor | Low F–E fragment with a sparse pad. Leave room for the retry action. |

Keep stretches of routine play sparse and give state changes different energy without
crowding warnings. Map tension from public, visible information such as the rod bend.
Use hysteresis when selecting between tension states and smooth the stem gains. Queue the
latest requested cue for the next available bar. Let the outgoing cue play through the fade.
Keep overlapping chords compatible at every allowed join. If cues need different meters,
tempos or unrelated keys, arrange a bridge or rework the transition pair onto a shared grid.
Keep the one-shot tied to the visual impact even if the next score bar comes later.

## Pick one production line

### Open

Shortlist one score family per game. Start with a composer's pack or related arrangements
from the same session. For a chiptune score, choose related loops, jingles and editable session files.
For sparse ambience, start with a sustained bed and arrange related layers around it.

1. Open the original asset page for each exact download. Verify author, filename, rights
   holder and licence version there, including any embedded sample restrictions. Record
   the page, verification date, licence URL and changes. Choose files cleared for editing
   and commercial redistribution, such as CC0 or CC BY, and include the credits and change
   notices for CC BY. A collection listing or a stream alone supplies no distribution grant.
   [CC0 deed](https://creativecommons.org/publicdomain/zero/1.0/) · [CC BY 4.0 deed](https://creativecommons.org/licenses/by/4.0/)
2. Spot the pack against the cue sheet in scene. Keep a consistent palette and harmonic
   language. Check tempo, key, meter, phrase lengths, pickups and loudness. Fill gaps with
   arrangements of the same material, where permitted. Use a stereo master as one `pad` stem.
3. Align first downbeats and decoded sample lengths to the shared grid. Trim tails and codec
   padding in an editor. Export the packaged files, audition several wraps, and check every
   permitted crossfade in both directions where applicable. Record `source.kind: "pack"`
   with author, source URL and licence in `game/assets/manifest.json`.

### Code

Stage a mood with the [audio pack installer](../packs/README.md) to copy the pinned the pinned synth library
bundle, runtime and full set of licence files. Add the composer when authoring original stems.
Load the local `Tone.js` and `ga-audio.js` as classic scripts before the view module. The
installer records the bundle and notice files in `game/assets/manifest.json`.

The example composer uses the pinned synth library synthesizers in offline contexts to render four
sample-aligned stems for each motif variation. They are two-bar sketches. Author longer
phrases and rests for a release, and use the approved motif, palette and variation
table. Use game-visible phase and tension to select a cue and set its stem gains.

```js
import { composeScore } from './compose-score.mjs';
import { createScore } from './ga-score.mjs';

const grid = { bpm: 120, beatsPerBar: 4, fadeBeats: 1 };
const audio = GAAudio.create({ storageKey: 'my-game-audio' });
const arrangements = {
  title: 'title', menu: 'menu', explore: 'explore', tension: 'tension',
  crisis: 'crisis', win: 'win', loss: 'loss',
};
let score;

audio.bindUnlock(document, async () => {
  const cues = await composeScore(Tone, grid, arrangements, audio.context().sampleRate);
  score = createScore(audio, { grid, cues });
  updateScore();
});

function updateScore() {
  if (!score) return;
  const phase = __GA__.phase();
  // Both helpers read the view and public state. cueFor also handles the shell and outcomes.
  const tension = visibleTension(__GA__.state());
  const cue = cueFor(phase, tension, __GA__.status());
  score.update(cue, tension);
}
```

Call `updateScore` when public phase, screen or pressure changes. Retain the latest view state
while preparing stems. Call `score.stop()` on teardown. The score uses the kit's music
level, ducking, master and mute. Each cue bank starts together at the playhead's bar offset
and fades in while the outgoing bank fades out. Stem gain changes happen within the bank
and preserve its playhead. Use the same player with decoded `audio.load()` buffers for
open or generated cues. Serve the browser assets locally. Keep this code out of headless
rules, observations and the simulation RNG. [the pinned synth library release](https://github.com/Tonejs/Tone.js/releases/tag/15.1.22)

### Generated

Use a host music tool that can export audio. Approve a theme anchor, then keep the motif
prompt fixed and vary only the target section. Where the tool accepts an original MIDI or
audio conditioning file, reuse the approved anchor. Request split stems from one
composition or derive them from one session. Example fixed prompt for the brief above:

> Original instrumental fishing score. 120 BPM, 4/4, D minor. On a D pedal,
> D4 A4 F4 E4 at 1, 1-and, 2, 2-and. Keep that opening contour and downbeat grid.
> Quiet felt pluck, warm sine-like pad, soft bass, brushed pulse. Eight bars, clean
> first downbeat. Leave the foreground clear for water and reel transients.

Append a direction such as “crisis section, octave-up answer and a denser pulse” or
“loss section, low F–E echo, bass drops away.” Ask for each cue in the sheet, and render
stingers as isolated one-shots. A prompt alone cannot establish pitch, meter or decoded
length. Listen against the approved anchor, measure the tempo and downbeats, edit into
the shared grid and reject takes whose motif or performance cannot be aligned. Keep the
approved audio, prompt, job ID, model and edits. Open the provider's terms for the intended
release and record the rights and date. Use the [generated manifest workflow](audio-lines.md#package-the-audio).
[Example host API](https://elevenlabs.io/docs/api-reference/music/compose) · [Example music terms](https://elevenlabs.io/music-terms)

## Verify in play

The [A9 probe](automated-checks.md#music-cue-sheet-and-routes) verifies existence, decoded
alignment and timing with seeded clicks. A8 checks the declared stingers against the
visual impact. A timing pass still needs an audition for clashing harmony, buried action
sounds, jarring mix changes and motifs that disappear in their variations. Listen through
wait → pressure → release, both endings, a quick reversal and several wraps, on headphones
and a phone speaker. Save the scene and transition timestamps alongside the A7–A9 evidence.
