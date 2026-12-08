# Synthesis recipes

Every recipe below is implemented in `kit/ga-audio.js` (`GAAudio.recipes`). Levels were measured
by rendering each recipe once through the kit's default buses and master chain in an
`OfflineAudioContext` at 48 kHz in a headless browser, then metering with `ga_harness.audio.loudness`
(BS.1770-5). From the repo root, run `python -m ga_harness.audio.measure_kit` to reproduce.
Momentary loudness integrates 400 ms, so very short sounds read low on it; judge them by peak.

Notation: `env(a, peak, hold, d)` = linear attack `a` s to `peak` (dB, pre-bus), hold, then
exponential decay over `d` s to -80 dB. Frequencies in Hz. `p` = per-play pitch factor
(±50 cents random unless `vary: false`).

## Building blocks (why the numbers look like this)

- **Attack ≥ 1 ms, never 0.** A gain step from 0 to full is a click. 1–5 ms for percussive,
  10 ms or more for tonal pads.
- **Exponential decays** sound natural because perceived loudness is logarithmic;
  `exponentialRampToValueAtTime` cannot reach 0, so ramp to `peak × 1e-4` (-80 dB) and `stop()`
  the source just after.
- **Noise** is one 2 s white buffer and one brown buffer per context, looped and started at a
  random offset; filtering shapes it into clicks, whooshes, wind and crowds.
- **Square waves** are bright and old-console; soften with a low-pass at 4–7 kHz. **Triangle**
  is the friendly default for UI tones. **Sine** for sub-bass thumps and pure ticks.
- **Intervals carry meaning.** Rising perfect fifth or major arpeggio = yes/gain; the same
  falling = back/loss; minor second (beating) = wrong; falling minor triad = failure.

## UI family (bus `ui`)

| Recipe | Construction | Duration | Peak / M-max (dBFS / LUFS) | Use |
|---|---|---|---|---|
| `tick` | white noise → band-pass 3500 Hz Q 2, env(1 ms, +3 dB, 0, 30 ms); plus sine 1800·p, env(2 ms, -1 dB, 0, 25 ms) | 40 ms | -24.6 / -46.4 | every button press, including the idle action |
| `hover` | sine 2400·p, env(2 ms, -18 dB, 0, 20 ms) | 30 ms | -44.3 / -64.4 | pointer enters an actionable hotspot; never on touch |
| `confirm` | triangle E5 659.25 then B5 987.77, 70 ms apart, each env(4 ms, -12 dB, 0, 120 ms) | 220 ms | -12.1 / -30.0 | a decision is committed |
| `cancel` | the same notes falling (B5 → E5), -14 dB | 200 ms | -14.1 / -33.3 | back, undo, close |
| `deny` | square G3 196.00 + G#3 207.65 (minor second, ~12 Hz beating) → low-pass 900 Hz, env(5 ms, -15 dB, 30 ms, 140 ms) | 220 ms | -15.7 / -32.9 | illegal action; dull, short, never alarming |

## World family (bus `sfx`)

| Recipe | Construction | Duration | Peak / M-max | Use |
|---|---|---|---|---|
| `coin` | square B5 987.77·p for 70 ms then E6 1318.51·p, low-pass 6 kHz, gain -14 dB held 70 ms then exp. decay to 350 ms | 360 ms | -9.3 / -17.9 | money or resource gained |
| `spend` | sines 2100, 3300, 4700·p (inharmonic "bell"), peaks -10/-13/-16 dB, decays 250/200/150 ms; noise → high-pass 4 kHz, 20 ms tick | 270 ms | -19.5 / -29.1 | money paid out, resource used |
| `thud` | sine 160·p falling exponentially to 45 Hz in 120 ms, env(2 ms, 0 dB, 0, 220 ms); noise → low-pass 800 Hz, env(1 ms, -8 dB, 0, 50 ms) | 250 ms | -15.3 / -26.4 | impact, a door shutting, a default landing |
| `whoosh` | noise → band-pass Q 1.2 sweeping 300 → 2500·p Hz in 280 ms; gain 0 → -9 dB at 120 ms → 0 at 300 ms | 300 ms | -12.4 / -23.5 | transitions, something flying across the screen |
| `warn` | two sine thumps 120 → 50 Hz in 80 ms, 180 ms apart ("lub-dub"), peaks -6 / -10 dB, decay 120 ms | 340 ms | -6.4 / -23.1 | a meter approaching its threshold; repeat faster as it nears |

## Stingers (bus `stinger`, duck beds by -8 dB)

| Recipe | Construction | Duration | Peak / M-max | Use |
|---|---|---|---|---|
| `success` | triangle C5 E5 G5 C6 (523.25, 659.25, 783.99, 1046.50), 90 ms apart, -13 dB, last note 800 ms decay; square one octave up at -27 dB; low-pass 7 kHz | 1.1 s | -6.1 / -16.5 | beat cleared, win |
| `failure` | triangle A4 F4 D4 (440, 349.23, 293.66), 160 ms apart, -12 dB, last note 900 ms; low-pass closing 2400 → 500 Hz over 1 s | 1.3 s | -6.6 / -16.5 | beat lost, game over: sober, not mocking |

## Beds (always on during play)

| Bed | Construction | Level alone (20 s) |
|---|---|---|
| `room` | brown noise → low-pass 500 Hz Q 0.5, cutoff drifting ±150 Hz with a 0.07 Hz LFO, -6 dB; fade in with time constant 0.8 s | (subset of murmur) |
| `murmur` | `room` + white noise → band-pass 700 Hz Q 0.8, amplitude-modulated at 4.3 Hz (syllable rate) depth 0.4, -14 dB | -25.4 LUFS integrated, -13.3 dBTP |
| music (4 layers, intensity 1) | see below | -23.6 LUFS integrated, -12.2 dBTP |

Other beds follow the same pattern: wind = band-pass noise with a slow random cutoff walk; rain =
high-passed noise plus sparse 2 ms clicks; machinery = a low sine pair 0.5–2 Hz apart (beating)
plus band-passed noise; night = sparse filtered "crickets" (4–5 kHz sine pulses at 15–20 Hz
amplitude modulation). Keep any loop at least 20 s, or not a loop at all (generated).

## Adaptive music engine (bus `music`)

Four vertically layered parts on one clock, A minor, Am–F–C–G, 96 BPM, eighth-note scheduler:

| Layer | Fade-in over intensity | Construction |
|---|---|---|
| pad | 0 (always) | triangle triads, 400 ms attack, held 3.4 beats, released by beat 4, low-pass 1200 Hz, -20 dB |
| bass | 0–0.25 | sine root, beats 1 and 3, decay 1.6 beats, -12 dB |
| pulse | 0.25–0.5 | white noise → high-pass 6 kHz, off-beat eighths, 50 ms, -22 dB |
| lead | 0.5–0.75 | triangle motif on eighths 1, 4, 7, -20 dB |

`music.update(phase, tension)` combines the phase floor and an observable pressure signal.
The layer gains settle over about 2 s. A 25 ms lookahead loop schedules notes that fall
within the next 100 ms of `AudioContext.currentTime`. For section changes, author a
transition on a shared bar grid. See [adaptive music](adaptive-music.md).

Replace the stock progression per game: a calm management sim wants major-mode, slower
(70–90 BPM), more pad; a timing arcade wants 120–140 BPM and a stronger pulse. Tempo and key
are art direction; the layering mechanism stays.

## Mapping game events to recipes (pattern)

```js
const audio = GAAudio.create({
  storageKey: 'ga-audio-' + GAME_ID,
  phaseIntensity: { opening: 0, rush: 0.5 },
});
audio.bindUnlock();                                   // opens audio after the first gesture can paint
audio.onCaption((text) => captionEl.textContent = text);
document.addEventListener('click', (e) => {          // input acknowledgement: immediate
  if (e.target.closest('[data-ga-action]')) audio.play('tick');
});
function consume(S) {                                 // world answers: on the impact frame
  for (const e of newEvents(S)) {
    if (e.kind === 'deposit') later(COIN_FLIGHT_MS, () => audio.play('coin'));
    if (e.kind === 'default') audio.play('thud', { caption: '[a loan goes bad]' });
    if (e.kind === 'shortfall') audio.play('deny', { bus: 'sfx', caption: '[the till is empty]' });
  }
  audio.music.update(window.__GA__.phase(), clamp01(S.queue.length / S.vaultCapacity));
}
```

## Open-source generators (reuse with provenance)

- A small generated-effects library can render a sound into an `AudioBuffer` from about 20
  numeric parameters. Check the controls for pitch, duration and envelope before using it.
- Use a preset synthesizer for short pickup, laser, explosion, power-up, hit, jump and selection cues.
  Tune duration and pitch around the game's action timing.

Record either in `game/assets/manifest.json` as `{ "kind": "code", "url", "author", "licence" }`
even though no file asset ships.

## Sources

- Measurements from the kit recipe probe on 2026-11-30, headless browser automation (browser automation 1.65.1),
  48 kHz. Numbers vary by about ±0.5 dB between runs because noise buffers are random.
- [Precise web audio scheduling](https://web.dev/articles/audio-scheduling)
  (25 ms timer, ~100 ms lookahead, schedule on `currentTime`).
- Adaptive music talk on pure vertical layering,
  2021-10-20 (synchronised layers, a six-layer system, layers as progress).
- Andy Farnell, *Designing Sound*, the academic publisher 2010 (procedural sound design method; book, not
  re-checked page by page).
- Note frequencies: 12-TET with A4 = 440 Hz.
- The ±50 cents / ±1.5 dB variation and the 30 ms repeat guard are practice values chosen for
  this kit, not taken from a published standard (unverified as industry norms).
