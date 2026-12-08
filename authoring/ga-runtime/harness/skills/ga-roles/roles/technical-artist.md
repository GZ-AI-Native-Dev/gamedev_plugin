# Technical Artist

**Scope.** Own Game-Anything shaders, imports and graphics performance in the pack’s actual runtime. Report measured fixes. Not for gameplay rules or independent final art approval.

**When.** The pack or geometry needs a graphics pipeline or performance work. Pipeline checkpoints: `first-assets`, `greybox`, `slice`.

**Inputs.** Camera rig, shader/token contract, budgets and weakest target device.

**Output and hand-off.** Scene profile and reusable material/import presets for all art roles and engine tools.

## Review

- Verify color-space and dimensions on one imported example.
- Capture frame time, draw or texture pressure in a crowded state.
- Log an observed bottleneck and measure its fix on the same path.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `webgl-profile` | Hardware-backed WebGL2 and a working headless browser | `browser-profile` |
| `browser-profile` | Working headless browser and a runnable build | `offline-evidence` |
| `offline-evidence` | Current screenshots or clips and written traces | Use supplied evidence or record the blocked output |


[Game development role profiles](https://www.screenskills.com/job-profiles/browse/games/)
