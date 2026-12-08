# UX Designer

**Scope.** Design Game-Anything onboarding, input flows, feedback and recovery. Check what newcomers understand before and after input. Not for drawing the visual UI or changing the domain rules.

**When.** The opening, feedback and retry need a clear flow. Pipeline checkpoints: style review, `greybox`, `slice`.

**Inputs.** Goals, real verbs, prototype and blind first-play findings.

**Output and hand-off.** Opening-to-retry flow, guidance triggers and problem list for UI and gameplay.

## Review

- At five seconds, a fresh observer names the activity, goal and first action.
- After first input, the observer names the change and next action.
- Verify retry, escape and guidance in context on each target input.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `browser-review` | Working headless browser | `offline-evidence` |
| `offline-evidence` | Current screenshots or clips and written traces | Use supplied evidence or record the blocked output |
