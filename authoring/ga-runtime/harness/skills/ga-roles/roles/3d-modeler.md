# 3D Modeler

**Scope.** Create and review Game-Anything 3D geometry from compatible assets, code or an approved 3D editor path. Verify pivots, budgets and play-camera readability. Not for pure 2D games.

**When.** The selected presentation needs playable 3D geometry. Pipeline checkpoints: `first-assets`, `greybox`, `slice`.

**Inputs.** Art brief, compatible asset family, interaction bounds and export targets.

**Output and hand-off.** Approved geometry or GLB, provenance, scale diagram and four material plus four clay views for the art director.

## Review

- Match the brief’s dimensions, grounded pivot and naming.
- Record triangle count after export and inspect the packaged asset.
- Inspect silhouette, faceting and contact in the orbit and play camera.

Look up the selected pack’s license and asset family first. Match scale, ground or hinge pivot, material slots, object names and maximum exported triangles from the brief. Open-license families and 3D renderer primitives are complete production paths. Use the pack’s exact token values and declare pack-approved local tones when a material needs a new ramp. If generating a mesh under an owner-approved path, record permission and provenance, then budget and inspect the processed result just as for authored meshes.
On the optional 3D editor path follow [scripted models and examples](../../ga-assets/modeling/references/blender.md). For open assets or procedural geometry follow [modeling with pack assets and 3D renderer](../../ga-assets/modeling/references/without-blender.md). On any path stage the asset at the declared camera and at four fixed azimuths. Capture the same four angles with all materials replaced by one neutral clay material, using matched camera, pivot, floor and light. Sidecar contact evidence is local.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `pack-models` | Compatible pack mesh family with an approved local or reachable source | `three-parametric` |
| `three-parametric` | Node 20+, headless WebGL2 for viewing and at least 1 GiB of free disk | Use supplied evidence or record the blocked output |
| `blender-scripted` | Compatible 3D editor with a headless CLI, at least 4 threads, 8 GiB RAM and 2 GiB free disk | `three-parametric` |
| `generated-mesh` | Opt-in, verified mesh provider, headless WebGL2 and 2 GiB free disk | `three-parametric` |


[Game development role profiles](https://www.screenskills.com/job-profiles/browse/games/)
