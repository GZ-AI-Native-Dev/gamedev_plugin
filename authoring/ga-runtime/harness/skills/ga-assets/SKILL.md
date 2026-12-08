---
name: ga-assets
description: Import local art and sound into a Game-Anything browser package with ga assets import. Use for rigged GLBs, prop mounts, collision proxies, sprite sheets, seamless WAV loops and asset budgets. Not for choosing visual references or generating new artwork.
---

# Import art and sound

Start with one asset in its real scene. Decide the camera, play-scale size, planted point and contact pose before importing the rest of the set. Author a held prop around its grip so its own origin and orientation line up with the character's attachment. Try the actual action and listen through the loop seam in the browser.

Use `npx ga assets import <package> <source> --recipe <file.json> --json`. Add `--license own` for original sources or supply the open licence, author and source URL. A file already listed under `game/assets/` inherits its manifest provenance. Save the recipe with the project so the same source and recipe can reproduce the bundle. [Recipes and runtime contract](references/import-recipes.md)

Owner-authorized imports identify the rights holder, an evidence pointer and the authorized
scope. The importer API takes `sourceKind: 'owner-authorized'`, `rightsHolder`,
`authorizationEvidence` and `scope: 'private' | 'public'`. Public redistribution also needs a
supported open licence. Keep private assets and the authorization document in the private
project workflow.

Load shipped paths from the returned entries. Use the engine's decoder for the model's `codec`. Put the prop at identity under the attachment node and use the exported pivot and collision dimensions in the appropriate coordinate space. For a trimmed sprite, use its reported pivot and output size. For a baked audio loop, loop the full WAV.

Open `qa/asset-import/index.html` for textured and clay views, sampled clip poses, audio playback and configured budget measurements. Review the mesh at game scale on both target layouts. Compare the contact pose and the return to idle in motion. Use the package's gameplay screenshots for the visual review.

To build a low-poly prop from a public release, follow [modeling without an external editor](modeling/references/without-blender.md). Development checkouts with the .py authoring scripts can also use [scripted modeling in a 3D editor](modeling/references/blender.md). The `modeling/examples/` recipes are a workshop ladder and bench.
