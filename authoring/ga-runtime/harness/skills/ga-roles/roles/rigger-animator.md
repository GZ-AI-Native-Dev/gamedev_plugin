# Rigger & Animator

**Scope.** Create Game-Anything sprite motion, transforms or skeletal animation. Verify contact, recovery and reduced-motion cues in play. Not for controlling final game outcomes.

**When.** Idle and action motion need an accountable owner. Pipeline checkpoints: `first-assets`, `greybox`, `slice`.

**Inputs.** Cast and prop assets, interaction events, pivots and action timings.

**Output and hand-off.** Motion clips or state transforms, reduced-motion mapping and contact frames for VFX and gameplay.

On the `code-motion` path, use a native GLB, sprite atlas or procedural parts from
the [animator tool paths](../../ga-animation/references/tool-paths.md). Connect state,
contact and reduced motion through the [animation kit](../../ga-animation/kit/README.md).

## Review

- Inspect idle and input movement in a normal play capture.
- Show anticipation, contact and recovery plus any foot or tool anchor.
- Replay reduced motion and verify it keeps the same outcome and readable feedback.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `blender-rig` | Skeletal animation in 3D, a compatible 3D editor with a headless CLI and the editor’s hardware budget | `code-motion` |
| `engine-motion` | Verified web-capable engine | `code-motion` |
| `code-motion` | Node 20+ | Use supplied evidence or record the blocked output |


[Game development role profiles](https://www.screenskills.com/job-profiles/browse/games/)
