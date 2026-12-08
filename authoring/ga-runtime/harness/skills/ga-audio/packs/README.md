# Audio packs

Choose the audio mood while choosing the visual style. The style pack carries the stable
`audio.moodId`. Listen to the default and to one alternative with a similar pace at the
target-screen review. Record the chosen ID and one scene-specific sound in `design/audio.md`.
For a genre or owner preference that calls for a different mood, the explicit choice wins.

| Mood ID | Score and pacing | Effect family in the asset ledger |
| --- | --- | --- |
| `cozy` | Window Seat · fingerpicked triple meter, 78 BPM | RPG Audio |
| `tense` | The Narrow Mark · five uneven beats, 106 BPM | Sci-fi Sounds |
| `playful` | Parade of Pockets · toy mallets and skips, 116 BPM | Menu and action cues |
| `eerie` | Rooms Below · slow glass voices and half-step friction, 59 BPM | RPG Audio |
| `heroic` | Raise the Span · broad fourths and floor toms, 108 BPM | Impact Sounds |
| `calm-focus` | Clear Workbench · felt keys and space, 71 BPM | Impact Sounds |
| `retro-arcade` | Extra Lane · square-wave hook and climbing bass, 138 BPM | Digital Audio |
| `noir` | After the Last Table · swung eighths and minor ninths, 84 BPM | Casino Audio |

Each set has select, confirm, blocked and contact effects from one CC0 family. The
[source catalog](sources.json) binds each original Ogg file and upstream licence to a fixed
commit URL and SHA-256. The vendored files retain the original bytes. The music is an
original synthesized arrangement with two opening bars, eight loop bars, two closing bars,
four pressure layers and separate win, lose and level-up stingers. The motif sits in
the always-on layer so it survives low-pressure play. Loops and layers share sample-accurate
bar lengths. A terminal cue hits at the visual result. The outro follows on the next bar.

## Audition

Run from the checkout and open `http://127.0.0.1:8840/skills/ga-audio/packs/audition/`.

```sh
python3 -m http.server 8840 --bind 127.0.0.1
```

Play through the loop twice at low pressure. Move the slider to full pressure, try the
contact cue over it, and press Win or Lose while the score runs. The pressure slider
adds bass, pulse and an answering melody. Reduced audio keeps useful feedback and speech
with a quieter mix, and Mute silences everything. The cue buttons also work by themselves.

## Stage and wire one set

Install the [Python tools](../../../py/README.md#setup-and-tests) before staging a mood.

```sh
python -m ga_harness.audio.stage cozy path/to/package/game
```

This copies the selected four effects, their licence, the shared runtime and the local synthesis dependency. It checks the original bytes and merges the provenance into the asset
manifest. Commit the licensed files and notices alongside the game. A repeated install of
the same version is safe. If the destination has a different staged mood or changed kit
files, review those files before changing the selection.

Load `audio/kit/ga-audio.js` and `audio/kit/vendor/tone/Tone.js` with local script tags.
From a module in the game root:

```js
import { moods } from './audio/packs/moods.mjs';
import { composeMood } from './audio/packs/compose.mjs';
import { createMoodPlayer, loadEffects, playEffect } from './audio/packs/player.mjs';

const selection = await fetch('./audio/packs/selection.json').then(response => response.json());
const audio = GAAudio.create({ storageKey: 'my-game:audio' });
let effects = {};
let player;

audio.bindUnlock(document, () => {
  loadEffects(audio, selection, new URL('./', import.meta.url)).then(({ buffers }) => { effects = buffers; });
  if (!player && globalThis.Tone) {
    player = composeMood(Tone, moods[selection.id], audio.context().sampleRate)
      .then(score => {
        const soundtrack = createMoodPlayer(audio, selection.id, score);
        soundtrack.intensity(publicPressure());
        soundtrack.start();
        return soundtrack;
      });
  }
});

// Use selected sounds with fallbacks even if the effects are still decoding.
function onContact() {
  playEffect(audio, selection.id, effects, 'contact', { caption: translate('audio.contact') });
}
```

During play, call `intensity(publicPressure)` on the resolved player when the visible
pressure changes. Call `stinger('level-up', stableEventId)` on the visual impact frame.
Call `finish('win' | 'lose', stableEventId)` on the corresponding result frame.
Call `stop()` and `audio.music.resetCeremonies()` between episodes, then start the
resolved player again. Render the score before a timed encounter so the ending cue is
available at its impact. When the browser cannot decode an effect, `loadEffects`
returns its ID in `missing` and `playEffect` uses the corresponding built-in Web Audio
cue. If the score cannot render, an authored asset that shares the approved motif
or the kit's adaptive Web Audio music can provide the bed. Use the kit’s built-in
success and failure stingers while a score is unavailable. Input acknowledgement and
visible outcomes stay available throughout.

Use a localizable audio settings panel. Bind master and music separately, group
`ui`, `sfx` and `stinger` for the effects control, and bind `voice` independently when
speech ships. Keep independent authored levels underneath the user's combined effects
slider. Wire the reduced-audio toggle to `audio.setReduced()`, mute to `audio.setMuted()`,
and initial states to `audio.reduced()` and `audio.muted()`. Use `audio.play('speaker-id', {
bus: 'voice', buffer, caption })` for dialogue with bed ducking. For repeated ambience
or cosmetic feedback use `optional: true` and show any informative cue visually.

For a distinctive physical action, choose a compatible effect from the same licensed
family and gain-match it with the existing cues. Map it to the frame where the world
changes. If a signature event needs a different library, select a coherent replacement
family for the whole set. Record the event, onset, visible equivalent and source.

## Review

From the checkout root, run `python -m ga_harness.audio.pack_probe cozy` for loudness and
loop-seam measurements. Add `--capture <local-dir>` to export a session and a cue reel, or
run with `--tune` to compute gain suggestions. Have a fresh
reviewer compare the mood, stingers and hierarchy with the target brief. Check actual
play on headphones and a phone speaker, including a quiet room and a scene with repeated
actions. Ask the owner to hear the loop join, whether the score becomes tiring, whether
the art and sound belong together, and whether both results feel fair.
