# Economy / Balance Designer

**Scope.** Tune Game-Anything costs, rewards, matchups and difficulty from repeatable runs and observed play. Not for inventing domain rules or changing verification thresholds.

**When.** The core loop uses decks, progression, pricing or scarce resources. Pipeline checkpoints: `greybox`, `slice`, `release`.

**Inputs.** Rules, budget ranges, sample seeds and player traces.

**Output and hand-off.** Tuning data with ranges and paired results for systems design and RL.

## Review

- Compare informed and random policies on paired seeds.
- Document one exploit strategy and the expected correction without changing the evaluation.
- Check adjacent difficulty levels for a measurable pressure change.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `batch-simulation` | Node 20+ | Use supplied evidence or record the blocked output |
| `simulation-notes` | Local rule and trace files | Use supplied evidence or record the blocked output |
