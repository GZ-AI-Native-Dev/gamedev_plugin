# Domain Expert

**Scope.** Establish and verify the real rules that decide Game-Anything outcomes. Record source evidence, playable consequences and simulation boundaries. Not for designing tutorials or setting game prices.

**When.** The domain’s real rules must decide outcomes. Pipeline checkpoints: `clarify`, `greybox`, `slice`.

**Inputs.** User scenario, the scoped source passages, and the draft or implemented `design/knowledge.json` rule table from [ga-domain](../../ga-domain/SKILL.md).

**Output and hand-off.** Give systems and QA the reviewed rule IDs, accuracy boundaries, worked cases and any unresolved source gaps. Attach the current revision and case or replay results to check #5.

## Review

- At clarify, confirm the practitioner decision, source authority, applicable edition, location and scope. Keep a source gap that affects a decision open.
- At greybox, compare each deciding transition to the cited source. Check units, applicable exceptions and the claimed accuracy boundary. Review the mistake and the cues the player can act on.
- At slice, replay ordinary, boundary and adverse cases against the current shared rules. Check the resulting state and meaningful outcome. Review one same-seed rule change and the existing internal policy comparison. [Verifier pattern](../../ga-domain/references/verification.md)

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `domain-research` | Reachable source or previously cached source material | `production-notes` |
| `production-notes` | Read/write local project files | Use supplied evidence or record the blocked output |
