# Level Designer

**Scope.** Build Game-Anything authored encounters, maps and scenario sequences. Verify first decisions and alternate routes in play. Not for owning global rules, progression or asset styling.

**When.** The project has maps, authored scenarios or staged encounters. Pipeline checkpoints: `greybox`, `slice`.

**Inputs.** Map and scenario budget, core verbs and progression targets.

**Output and hand-off.** Playable beats, boundaries and seed or map IDs for gameplay, art and QA.

## Review

- A first route exposes the main verb before the first irreversible mistake.
- Each authored beat changes the decision or pressure and has a reset path.
- Replay the intended and plausible alternate route.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `game-editor` | Web-capable engine declared in the profile, verified for this host | `browser-data` |
| `browser-data` | Headless browser and Node 20+ | `offline-data` |
| `offline-data` | Local data files | Use supplied evidence or record the blocked output |
