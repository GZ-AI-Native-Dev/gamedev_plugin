# Gameplay Programmer

**Scope.** Implement Game-Anything input, shared-rule actions and scene feedback through the ordinary browser path. Verify reset and replay. Not for signing off your own implementation.

**When.** The real controls need to reach the same game rules. Pipeline checkpoints: `greybox`, `slice`, `release`.

**Inputs.** Systems rules, legal actions, interface flow and asset hand-offs.

**Output and hand-off.** Browser feature and traces for QA, shared-rule and rendering changes for the RL engineer.

## Review

- A real input reaches the shared action path and visibly changes the scene.
- A saved seed/actions trace reproduces the same state.
- Replay reset, invalid input and both important outcome paths.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `game-editor` | Web-capable engine declared in the profile, verified for this host | `browser-runtime` |
| `browser-runtime` | Node 20+ and a working headless browser; 3D also needs WebGL2 | `node-runtime` |
| `node-runtime` | Node 20+ for reproducible headless rules and browser handoff | Use supplied evidence or record the blocked output |


[Game development role profiles](https://www.screenskills.com/job-profiles/browse/games/)
