# Audio accessibility

A Game-Anything game must be fully learnable and winnable with the sound off: many players
are d/Deaf or hard of hearing, play in class or on a train, or simply never unmute. Sound
reinforces; it never carries information alone.

## Requirements (each maps to a published guideline)

| # | Requirement | Guideline |
|---|---|---|
| 1 | Every informative sound has a visual equivalent in the world (a coin flies, a meter flashes, the screen shakes) | game guidance "Ensure no essential information is conveyed by sounds alone" (basic) |
| 2 | Significant non-speech sounds get a caption when not already obvious on screen: `[till rings]`, `[crowd grows louder]`, with `<` / `>` when the source is off screen | game guidance "Provide captions or visuals for significant background sounds"; platform criterion 104 (captions for important sounds, spatial indicators) |
| 3 | Separate volume for master, music, effects (and speech, if any), plus mute | game guidance "Provide separate volume controls or mutes for effects, speech and background / music" (basic) |
| 4 | Audio that plays automatically for more than 3 s (music, beds) can be paused/stopped or has a volume control independent of the system, reaching zero | web accessibility criterion 1.4.2 Audio Control (level A) |
| 5 | Captions/subtitles can be on before any sound plays; settings reachable from the first screen | game guidance "Ensure subtitles/captions are or can be turned on before any sound is played"; platform criterion 104 |
| 6 | Sounds for different objects/events are distinct from each other (pitch contour, timbre, rhythm), not one beep reused | game guidance "Ensure sound / music choices for each key objects / events are distinct from each other" |
| 7 | Stereo panning never carries the only cue; offer a mono toggle if pan is used | game guidance "Provide a stereo/mono toggle" (intermediate) |
| 8 | Speech, if any, is subtitled with the speaker named; background kept low under speech | game guidance "Provide subtitles for all important speech", "Keep background noise to minimum during speech"; platform criterion 104 |

## Caption style

- Bracketed, lower case, present tense, describing the meaning, not the waveform: `[vault door
  slams]`, not `[loud bang sound]`. Chinese UI: `【金库门砰地关上】` or `［柜台铃响］`; pick one
  bracket style per game.
- Shown in a fixed caption strip (bottom, above the action bar), solid or semi-opaque backing,
  ≥ the game's body text size, `aria-live="polite"` so screen readers announce it. platform criterion 104 asks
  for a configurable background and opacity, lines under 40 characters, at most two lines.
- Captions last as long as the sound, minimum about 1.5 s for reading (the caption style guide English
  guide's reading-speed limit is 20 characters per second for adults; Chinese 9 per second).
- UI ticks need no caption; their visual equivalent is the button's pressed state.

## Reduced audio

Offer reduced audio alongside mute, with saved preferences. The kit sets music and ambience
to zero, skips effects marked optional, lowers the UI and effects buses and keeps speech at
the player's chosen level. Essential cues retain their timing and on-screen equivalents.
Turning reduced audio off restores the player's original bus volumes and the current score
position. Include a separate voice volume for spoken lines.

## Comfort

- No sudden sound more than ~10 LU above the running session; no high-frequency sustained
  tones (> 8 kHz) in beds; no strobing audio-visual pairs.
- Failure sounds are sober. A learner who loses because of a misconception should feel
  informed, not mocked.
- Respect `prefers-reduced-motion` for screen shake; the sound of an impact stays.

## Sources

- game accessibility guidance, full list (gameaccessibilityguidelines.com/full-list/): the
  guideline titles and levels quoted above.
- Game-platform accessibility guidance 104, Subtitles and captions (
  updated 2026-11-13): captions for all important sounds with spatial indicators, enabled
  before first play, separate toggles, ≤ 40 characters per line, ≤ 2 lines, adjustable
  background and opacity, size ≥ 200 % scalable.
- web standards documentation, Understanding web accessibility criterion 1.4.2 Audio Control (w3.org/WAI/WCAG22/Understanding/
  audio-control.html).
- the caption style guide Partner Help, "English (USA) the timed caption guide" and "Simplified Chinese Timed
  Text Style Guide": 20 / 9 characters per second for adult programmes.
- The ~10 LU comfort ceiling and > 8 kHz advice are practice values (unverified as standards).
