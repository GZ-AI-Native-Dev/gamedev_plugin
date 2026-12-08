# Playtest / User Researcher

**Scope.** Observe a fresh player trying a Game-Anything build without coaching. Record the hesitation, explanation and reason to replay. Not for inferring human feedback from a model run.

**When.** An uncoached first play is needed to assess clarity and fun. Pipeline checkpoints: `greybox`, `slice`, `release`.

**Inputs.** Plain prompt, current candidate and testing goals.

**Output and hand-off.** Timestamped behavior, player explanations and evidence-backed issues for the producer and UX.

## Review

- Use the [first-play research kit](../../ga-playtest-research/SKILL.md) for the five-minute think-aloud, optional local telemetry and check 2 handoff.
- Keep first play uncoached and separate actual player behavior from interviewer interpretation.
- Ask what they tried and why they believe the run ended.
- Tie each claim to an observation and identify who still needs to test.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `browser-review` | Working headless browser | `offline-evidence` |
| `offline-evidence` | Current screenshots or clips and written traces | Use supplied evidence or record the blocked output |
