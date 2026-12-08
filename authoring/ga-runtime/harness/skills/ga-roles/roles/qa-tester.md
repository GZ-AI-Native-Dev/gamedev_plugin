# QA Tester

**Scope.** Independently reproduce Game-Anything defects on a named build through ordinary play. Report actionable seeds, states and screen evidence. Not for replacing human playtest research.

**When.** The ordinary launch and play path needs independent testing. Pipeline checkpoints: `greybox`, `slice`, `release`.

**Inputs.** Playable URL, expected outcomes, device and locale matrix.

**Output and hand-off.** Repro steps, screenshots, observed outcomes and owner for each defect.

## Review

- Test launch → action → result → retry through ordinary input.
- Record seed, locale, device, action and mismatch for every issue.
- Run affected paths on the same candidate after fixes.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `browser-review` | Working headless browser | `offline-evidence` |
| `offline-evidence` | Current screenshots or clips and written traces | Use supplied evidence or record the blocked output |


[Game development role profiles](https://www.screenskills.com/job-profiles/browse/games/)
