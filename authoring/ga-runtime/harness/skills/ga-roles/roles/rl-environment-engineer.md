# AI / RL Environment Engineer

**Scope.** Build and verify the Game-Anything headless environment, capability card, task splits, verifier and browser parity. Not for exposing hidden observations or evaluating against leaked solutions.

**When.** Every game must run headlessly and train a named agent capability. Pipeline checkpoints: `clarify`, `greybox`, `slice`, `release`.

**Inputs.** Shared rules, player actions, capability target and domain boundary cases.

**Output and hand-off.** Capability card, deterministic task generator, train/held-out specs, verifier and baseline traces for QA/release.

## Review

- Reproduce one seed and action trace in the browser and headless host.
- Verify normal and adverse terminal cases plus observation and legal-mask leak checks.
- Use disjoint splits, measurable difficulty and an informed-versus-baseline comparison.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `batch-simulation` | Node 20+ | Use supplied evidence or record the blocked output |
