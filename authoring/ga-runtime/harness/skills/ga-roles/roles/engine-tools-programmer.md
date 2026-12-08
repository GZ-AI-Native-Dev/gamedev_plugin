# Engine / Tools Programmer

**Scope.** Own Game-Anything content build tools, import interfaces and engine-to-browser handoff. Verify a real edit-to-preview path. Not for inventing game rules or visual direction.

**When.** The engine or content scale warrants a dedicated tooling owner. Pipeline checkpoints: `clarify`, `greybox`, `slice`.

**Inputs.** Template, measured toolchain, data formats and browser runtime budget.

**Output and hand-off.** Reproducible content build/import and failure diagnostics for gameplay and release.

## Review

- One real asset or data edit reaches a clean browser build.
- Re-run the build from empty generated output and compare results.
- Trace the failure path for malformed content and show the next repair step.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `game-editor` | Web-capable engine declared in the profile, verified for this host | `browser-runtime` |
| `browser-runtime` | Node 20+ and a working headless browser; 3D also needs WebGL2 | `node-runtime` |
| `node-runtime` | Node 20+ for reproducible headless rules and browser handoff | Use supplied evidence or record the blocked output |


[Game development career map](https://www.screenskills.com/starting-your-career/lesson-plans-and-classroom-resources/career-maps/games-career-map/)
