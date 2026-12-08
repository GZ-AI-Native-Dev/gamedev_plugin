# Localization Lead

**Scope.** Own Game-Anything string coverage, terminology and in-context fit for Simplified Chinese, English and agreed extra locales. Not for approving missing or unreachable localized states.

**When.** Every game ships simplified Chinese and English, plus any agreed extras. Pipeline checkpoints: style review, `greybox`, `slice`, `release`.

**Inputs.** User language decisions, string keys, speaker context and live build.

**Output and hand-off.** String tables, consistency notes and locale replay matrix for UI and release.

## Review

Use [ga-localization](../../ga-localization/SKILL.md) for glossary and layout diagnostics.
At slice and release, give a fresh reviewer the current build and the
[native-reader checklist](../../ga-localization/references/native-reader-review.md).

- Validate identical base keys including accessible names and dialogs.
- Switch with ?lang= and replay matching decisions on each base locale.
- Review smallest portrait and longest strings at opening and result.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `browser-locales` | Working headless browser and locale tables | `locale-tables` |
| `locale-tables` | Local locale tables | Use supplied evidence or record the blocked output |
