# Adaptive music and ceremony cues

Take the same fishing seed through waiting, a sustained fight and the landed result. The world
already exposes the tension in the line. Use that public value to change the mix, and keep the
bite and strain warnings audible at peak intensity. Each phase can define a minimum music
intensity. Use the same public signal for the player and the agent's observation. The audio
scheduler and volume live in the view and have no effect on hashes, rewards or results.

## Wire the vertical slice

Copy `kit/ga-audio.js` into the playable package and load it before the view. In this fishing
example, `lineStrain` is a public normalized value derived from the same state that bends the rod.
Register the score's startup through the audio-ready callback on the first-gesture binding.

```js
const audio = GAAudio.create({
  storageKey: 'my-fishing-game-audio',
  phaseIntensity: { shore: 0, waiting: 0.12, fight: 0.5, landing: 0.35 },
});
audio.bindUnlock(document, () => audio.music.start());

function draw(state) {
  audio.music.update(window.__GA__.phase(), state.lineStrain);
  // Draw the same strain in the rod and line.
}

function onFishBreaksSurface(catchId) {
  audio.music.ceremony(`landed-${catchId}`, { cue: 'success' });
}

function onEpisodeReset() {
  audio.music.resetCeremonies();
}
```

- The combined intensity is `floor + (1 - floor) * tension`. Missing phase IDs use a zero
  floor. The pad stays in, bass fades in over 0–0.25, pulse over 0.25–0.5, and lead over
  0.5–0.75. Once a layer reaches full gain it stays there. Existing sounds stay phase-aligned.
  Gain changes settle in about 2 seconds. Score motion follows sustained pressure while an
  immediate warning SFX still marks an actionable boundary.
- For file stems, first decode using `audio.load(url)`. Start with
  `audio.music.start({ stems: { pad, bass, pulse, lead } })`. Supply at least `pad`; all
  provided stems need the same decoded frame count and sample rate. They start together on
  the audio clock and keep looping underneath the gain changes. If music has distinct sections,
  author each section on the same bar grid and schedule its transition on a bar line.
- Call `music.ceremony(id, { cue, buffer, at, caption })` on the impact frame or schedule
  `at` in context seconds to match a known animation timestamp. `cue` defaults to
  `success`. The stinger goes through its dedicated bus and ducks music and ambience by 8 dB.
  IDs are once per episode. `ceremony` returns false when playback is locked, the cue is
  unknown, the ID already played, or another stinger occupies that time. Space authored
  ceremonies beyond the previous tail. A reset clears event IDs while any already scheduled
  stinger finishes. Keep the visual reveal and captions playable with audio muted.
- Beginning the ceremony with an anticipatory sound is optional. Play that on its own event
  with the matching animation. Keep the stinger on the reveal so a failed action, a small
  reward and a major win have distinct identities.

Review one loop from calm to peak to resolution, then repeat the signature action rapidly.
Listen on a phone speaker and in mono. List which world changes are audible while music is
at its busiest. Meter a representative 60 s pass and verify seeded ceremony routes with
[A8](automated-checks.md).
