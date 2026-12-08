# Texture / Material Artist

**Scope.** Create and review Game-Anything material palettes and texture sets under the declared light and memory budget. Not for changing mesh shape, rigs or interaction rules.

**When.** The chosen presentation needs original materials or texture variants. Pipeline checkpoints: `first-assets`, `greybox`, `slice`.

**Inputs.** UVs, light rig, palette roles and memory target.

**Output and hand-off.** Named material set, atlas budget and lit/swatches for modeler and technical art.

## Review

- Inspect identical materials under the declared light and worst scene backdrop.
- Record texture sizes, color-space intent and seam checks.
- Keep action states visually distinct at gameplay distance.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `shader-materials` | Headless WebGL2 | `flat-materials` |
| `blender-scripted` | Compatible 3D editor with a headless CLI, at least 4 threads, 8 GiB RAM and 2 GiB free disk | `flat-materials` |
| `flat-materials` | Local pack palette and surface definitions | Use supplied evidence or record the blocked output |


[Game development career map](https://www.screenskills.com/starting-your-career/lesson-plans-and-classroom-resources/career-maps/games-career-map/)
