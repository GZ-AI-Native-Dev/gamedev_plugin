# Audio review checklist

Use in polish rounds and in the independent review. Each line is answerable yes / no with
evidence (a file, a command output, a recording).

## Direction
- [ ] `design/audio.md` exists, with direction, references and a signature sound tied to the core rule.
- [ ] The cues share a family of timbres and distinguish the actions they serve.
- [ ] The code, open or gen line is declared, with recorded rights and provenance for every shipped file.
- [ ] Mood serves the setting named in `design/art.md` and `design/narrative.md`.

## Feedback
- [ ] Every action kind makes a sound on input (A3 PASS).
- [ ] Every knowledge consequence (each `K:violate` outcome in `design/design.md`) has a distinct sound family.
- [ ] Eyes-closed test: a listener can tell gain from loss and right from wrong on 10 random events.
- [ ] Consequence sounds land on the visual impact frame; none leads its picture.
- [ ] Repeated sounds vary; no identical retrigger within 30 ms.
- [ ] A threshold or rising danger is audible before it fails (warning sound or music layer).

## Mix
- [ ] A7 PASS: -20…-14 LUFS integrated over 60 s, ≤ -1 dBTP; value, date and command in `design/audio.md`.
- [ ] No sound jumps more than ~10 LU above the session; success and failure stingers within ~2 LU of each other.
- [ ] The score follows public phase and tension. Aligned layers stay in time through transitions.
- [ ] A8 PASS on seeded ceremony routes. Stingers land on the authored impact and duck the beds.
- [ ] Phone-speaker check: thuds and bass-only cues have a mid/high transient.
- [ ] No clicks at sound starts/ends or on mute/volume changes.
- [ ] No loop seam audible within 2 minutes of play.

## Platform
- [ ] A1 and A2 PASS; the first screen is fully playable before any sound.
- [ ] Context suspends on tab hide and resumes (A6).
- [ ] Nothing in rules (`rules.js`) touches audio; audio never calls the kernel's `rand`.
- [ ] Every audio file is compressed, in the manifest with a licence; total audio bytes reported.

## Accessibility
- [ ] Fully winnable muted (play one game with sound off).
- [ ] Captions for informative sounds; strip readable, `aria-live="polite"`.
- [ ] Mute plus separate master / music / effects volume, persisted, keyboard-operable (A5 PASS).
- [ ] No information carried by stereo position alone.

## Anti-patterns (any one is a defect)
- One beep for everything, or silence on most verbs.
- Direct `connect(ctx.destination)` from sources (no master bus, so no mute, limiter or ducking).
- Music or a stinger before the first gesture; a "click to enable sound" wall.
- Mocking failure sounds; harsh square-wave buzzers for wrong answers.
- `gain.value =` jumps; `setTargetAtTime` used as a mute.
- `setTimeout`-timed music; sound triggered in `apply()`; sound only outside `?fast=1` paths that the suites cannot hear.
- WAV files; unlicensed or "found on the internet" audio; voice lines with no subtitles.
