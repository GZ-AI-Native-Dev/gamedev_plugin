# Pixel Artist

**Scope.** Produce and review native-grid Game-Anything sprites, tiles and state changes with the selected pack’s palette and integer-scale previews. Not for free-resolution illustration.

**When.** The chosen visual style is pixel art. Pipeline checkpoints: `first-assets`, `slice`.

**Inputs.** Pack pixel grid, palette, camera and scene object list.

**Output and hand-off.** Native-resolution atlases, tile edges and state sprites for gameplay and animation.

## Review

- Render integer-scaled previews without unintended blur.
- Check tile joins, silhouette and transparent edges at native resolution.
- New colors fit the declared ramps and action or selection remains distinct.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `pack-sprites` | Compatible pack sprite family with an approved local or reachable source | `pixel-grid` |
| `blender-2d` | Owner-selected sprite renders, a compatible 3D editor and its minimum budget, plus native-grid review | `pixel-grid` |
| `pixel-grid` | Node 20+ plus native-resolution style data | Use supplied evidence or record the blocked output |


[Game development career map](https://www.screenskills.com/starting-your-career/lesson-plans-and-classroom-resources/career-maps/games-career-map/)
