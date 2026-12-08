# Narrative Designer & Writer

**Scope.** Design Game-Anything story triggers and write short, localized player lines that fit playable branches and speakers. Not for approving visual UI or recording voice talent.

**When.** The scope includes story, cast dialogue or branching context. Pipeline checkpoints: style review, `greybox`, `slice`.

**Inputs.** Activity, existing flow, cast, selected tone and locale lengths.

**Output and hand-off.** Trigger map plus localized string IDs and speaker notes for UI, localization and voice.

Use the [cast and line sets](../../ga-narrative/line-sets/README.md) to attach short
localized cues to actors and to events emitted by the shared rules.

## Review

- Every line has a visible trigger and speaker or a clear UI role.
- A replay follows each authored branch and can interrupt or dismiss optional speech.
- Lines fit the longest tested locale in context and avoid explaining rules the action already shows.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `writing-tables` | Local writing and locale files | Use supplied evidence or record the blocked output |
