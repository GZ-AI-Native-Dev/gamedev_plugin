# Voice Director

**Scope.** Direct Game-Anything casting intent and spoken performances, then hand off approved takes with locale and subtitle IDs. Not for projects without spoken performance.

**When.** The owner requested spoken performance. Pipeline checkpoints: `slice`, `release`.

**Inputs.** Speaker brief, approved lines, delivery budgets and release rights.

**Output and hand-off.** Approved takes with string ID, locale, subtitle and permission record for sound and localization.

## Review

- Listen to a line in context and verify direction, length and pronunciation.
- Replay interruption and mute with timed subtitles.
- Confirm performer permission and asset rights before delivery.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `voice-stems` | Owner-supplied voice workflow and `ffmpeg` | `voice-handoff` |
| `voice-handoff` | Owner-supplied voice workflow and local notes | Use supplied evidence or record the blocked output |
