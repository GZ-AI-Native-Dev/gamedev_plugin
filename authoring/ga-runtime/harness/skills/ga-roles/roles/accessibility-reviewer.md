# Accessibility Reviewer

**Scope.** Independently check Game-Anything input, motion, text, focus and sound barriers on the declared devices and settings. Not for treating a code scan as a playthrough.

**When.** Required controls and cues must be usable across supported inputs and settings. Pipeline checkpoints: style review, `greybox`, `slice`, `release`.

**Inputs.** Playable build, target device/input matrix, reduced-motion and sound behavior.

**Output and hand-off.** Repros and severity for UI, audio and gameplay owners.

## Review

Use the [accessibility toolkit](../../ga-accessibility/SKILL.md) for pack palettes,
input and settings playthroughs, and the optional `a11y` diagnostic.

- Traverse the loop via declared keyboard and touch inputs and check focus visibility.
- Check zoom/text fit, reduced motion and without audio or color alone.
- Record who can reproduce the barrier and whether a real user review is pending.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `browser-review` | Working headless browser | `offline-evidence` |
| `offline-evidence` | Current screenshots or clips and written traces | Use supplied evidence or record the blocked output |
