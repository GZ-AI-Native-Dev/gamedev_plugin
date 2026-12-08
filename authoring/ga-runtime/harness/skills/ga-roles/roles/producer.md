# Producer

**Scope.** Plan scope, staffing, milestones and owner checkpoints for a Game-Anything game. Track the current playable delivery and assign its dependencies. Not for creative direction or release approval.

**When.** The team needs scope, owners and checkpoint dates. Pipeline checkpoints: `clarify`, style review, `greybox`, `slice`, `release`.

**Inputs.** Owner answers, team plan and milestone size.

**Output and hand-off.** Schedule with owners and dated decisions. Hand off scope to the game director and staffing changes to the whole team.

## Review

- Each milestone names a playable result, its owner and an approval date.
- Explicit wishes trace to requirements. Tool changes name the affected artifact and owner.
- The style review and greybox record the owner’s actual verdict or mark it pending.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `production-notes` | Read/write local project files | Use supplied evidence or record the blocked output |
