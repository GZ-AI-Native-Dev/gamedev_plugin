# 2D Artist / Illustrator

**Scope.** Produce and validate Game-Anything illustration and sprites that fit the style pack, game scale and interaction states. Not for pixel-grid art or creating a visual UI system.

**When.** The presentation needs non-pixel illustrations or sprites. Pipeline checkpoints: `first-assets`, `slice`.

**Inputs.** Asset list, pack tokens, hit geometry, state and animation needs.

**Output and hand-off.** Named sprites and state variants with provenance for animation and engineering.

## Review

- Inspect silhouette at game size and on the busiest background.
- Compare frame alignment, stroke and palette against the approved anchor.
- Document source rights and all atlas rectangles.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `pack-sprites` | Compatible pack sprite family with an approved local or reachable source | `code-art` |
| `code-art` | Node 20+ and project style kit | Use supplied evidence or record the blocked output |
| `blender-2d` | Requested sprite renders, an appropriate 3D editor, 4 threads, 8 GiB RAM, 2 GiB free disk | `code-art` |
| `generated-image` | Opt-in and verified image provider | `code-art` |


[Game development role profiles](https://www.screenskills.com/job-profiles/browse/games/)
