# Mix and loudness

## Why integrated loudness, not peak

Loudness standards measure perceived level with a K-weighted meter (a high shelf and a
high-pass that approximate the ear), mean square over 400 ms blocks with 75 % overlap, an
absolute gate at -70 LKFS and a relative gate 10 LU below the ungated mean. LUFS and LKFS are
the same unit. True peak is measured on a 4× oversampled signal because the waveform between
samples can exceed the highest sample, and lossy encoding or a cheap DAC will clip on it.

`ga_harness.audio.loudness` implements exactly that, with the coefficients printed in the November 2023 edition
(stage 1 shelf and stage 2 high-pass for 48 kHz; the 48-tap, 4-phase interpolating FIR from
Annex 2). Self-test: a 997 Hz sine at -20 dBFS in one channel reads -23.01 LKFS, matching the
standard's note that a full-scale 997 Hz sine reads -3.01 LKFS.

## Targets for a browser game

There is no web-game loudness standard. The nearest published numbers:

| Source | Content | Integrated | True peak |
|---|---|---|---|
| Game audio mixing recommendations v03.02 (2015) | console titles | -24 LUFS ±2 LU | ≤ -1 dBTP |
| Game audio mixing recommendations v03.02 | mobile and handheld titles | -16 LUFS ±2 LU (LRA 10–15 LU) | not stated for mobile |
| 2018 internet loudness report, game hardware measurements | game consoles / portable game devices | -24 ±2 / -18 ±2 LKFS | — |
| EBU R128 | broadcast programmes | -23 LUFS | (not read from the page; see note) |
| Spotify | music, normalisation reference | -14 LUFS (Loud -11, Quiet -19) | ≤ -1 dBTP; ≤ -2 dBTP if master louder than -14 |

A web game is played on laptop speakers, phones and earbuds, often next to other tabs that
stream at about -14 LUFS. So use the **portable** column: target **-17 LUFS**, accept **-20 to
-14 LUFS** (the combined ranges of -18 ±2 and -16 ±2), true peak **≤ -1 dBTP**.
A console-style -24 LUFS mix would sound 7–10 dB quieter than everything else on the device.

Measure over a **representative session**: real play with beds, music and the usual density of
events, at least 60 s (the mixing recommendations do not specify an exact session duration). The suite's A7 drives the game with real clicks
for `--loudness N` seconds and meters a single 48 kHz stereo Web Audio destination mix.
It reports integrated, maximum momentary and maximum short-term loudness, sample peak and
true peak. At or below -60 dBFS sample peak it reports silence. A sample at full scale or a
true peak at or above 0 dBTP is flagged as clipping. A true peak above -1 dBTP fails even
with headroom below full scale. Missing or unsupported captures are `NOT_RUN`.

## Hierarchy inside the mix

Loudness tells you the whole is right; hierarchy tells you the parts are. Measured on the kit
(momentary max of one event, LUFS; beds integrated alone):

```
stinger success/failure  -16.5   |  coin   -17.9   |  whoosh -23.5   |  warn  -23.1
thud                     -26.4   |  spend  -29.1   |  confirm -30.0  |  deny  -32.9
music bed (intensity 1)  -23.6   |  ambience bed -25.4   |  60 s session  -18.8 integrated, -2.2 dBTP
```

Principles behind those numbers:
- **Feedback beats mood.** The world's answer to a decision (coin, thud, deny) must be clearly
  above the beds at the moment it plays; beds sit low and are ducked by stingers.
- **Good and bad are equally audible.** A failure must not be quieter than a success (players
  should notice their misconception's consequence), nor much louder (punishing).
- **UI is quiet.** Ticks confirm input; they are heard because they are immediate and bright,
  not because they are loud.
- **Low frequencies cost headroom** and vanish on phone speakers: give thuds a 1–3 kHz
  transient (noise burst) so they read on small speakers.

## Bus graph and master chain

```
ui ──────┐
sfx ─────┼──► master (user volume / mute) ─► glue comp ─► makeup +4 dB ─► limiter ─► trim -2 dB ─► destination
stinger ─┤                ▲
voice ───┘                │
amb ───► stinger duck ─► voice duck      glue: threshold -12 dB, knee 6, ratio 4, attack 3 ms, release 150 ms
music ─► stinger duck                    limiter: threshold -4 dB, knee 0, ratio 20, attack 1 ms, release 100 ms
```

`DynamicsCompressorNode` is not a brick-wall limiter, and the tested desktop browser adds automatic makeup gain
even below threshold (measured: a -30 dBFS 997 Hz sine comes out at -24.6 dBFS through a
-12 dB / 4:1 compressor and at -27.7 dBFS through -4 dB / 20:1, both knee 0). So these settings
were found by metering, not computed, and the master can still overshoot on dense moments. A7 is the authority: if it fails on true peak, lower `makeupDb` or
the limiter threshold, never remove the check.

## Ducking

The stinger stage ducks ambience and music by 8 dB with a 30 ms attack, holds through the
stinger and releases over 600 ms. The voice stage ducks the same beds by 7 dB with a 40 ms
attack and a 320 ms release. These are starting values for this kit. Dialogue and stingers
can coexist without canceling each other’s envelopes. Audition important speech and result
cues together at representative speaker volume. UI ticks leave the beds alone.

Set the full game’s representative 60 s route to -17 LUFS nominal, within -20 to -14 LUFS
and at or below -1 dBTP. Also meter a busy route with all cues and voice. Check music and
action contrast at real event density. The audio packs come with measured reference gains.
A shipped game’s effects, action rate and speaker treatment determine its final mix.

## Volume controls

- Linear sliders feel wrong because loudness is logarithmic. Map slider `s` in 0..1 to gain
  with `s²` or `10^((s - 1) × 40 / 20)` (a 40 dB range), and make 0 exactly silent.
- Persist in `localStorage` (wrapped in `try`; private windows throw) and restore before the
  first sound.
- Ramp every user change over 30 ms (`linearRampToValueAtTime`). `setTargetAtTime` never
  reaches its target: the probe measured a residual -58 dBFS when the kit used it for mute.

## Sources

- November 2023 standard, *Algorithms to measure audio programme loudness and true-peak
  audio level*: K-weighting tables, gating (400 ms, 75 % overlap, -70 LKFS, -10 LU), the -0.691
  constant and the -3.01 LKFS 997 Hz note, Annex 2 true-peak FIR. [Measurement standard](https://www.itu.int/rec/R-REC-BS.1770-5-202311-I/en)
- Internet loudness report (10/2018), *Loudness in Internet delivery of broadcast-originated
  soundtracks*: "−24±2 LKFS for game consoles and −18±2 LKFS for portable game devices", citing
  The responsive-loudness specification v1.10 was listed in a published PDF. The specification itself was not opened (unverified
  first-hand).
- Game Audio Network Guild, *IESD Mix Recommendations* v03.02, 2015-03-11: console -24 LUFS
  ±2 LU, ≤ -1 dBTP, meters conforming to the 2012 edition; mobile/handheld -16 LUFS ±2 LU. audiogang.org (PDF read).
- Spotify for Artists, "Loudness normalization" (support.spotify.com): -14 LUFS reference,
  -1 dBTP / -2 dBTP guidance, standardized loudness measurement.
- EBU, R 128 publication page (tech.ebu.ch/publications/r128): -23 LUFS, v5.0 (2023). The
  page read did not state the true-peak figure; the commonly quoted -1 dBTP is unverified here.
- browser API documentation, "Web Audio API best practices" (scheduled `AudioParam` methods override `.value`).
