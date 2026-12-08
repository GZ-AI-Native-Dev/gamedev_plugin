# Scripted models in a 3D editor

Use this path from a development checkout that contains both `scripts/build_asset.py` and `scripts/shapes.py` when `production/team.json` selects `blender-scripted`. For public releases, follow [modeling without an external editor](without-blender.md). The local scripts use the editor’s built-in glTF exporter and Workbench. They were exercised with editor version 5.2.4 in headless mode on macOS. Keep the GLB and clay evidence when changing engine or workstation.

Set width, depth and height in meters. Give parts semantic names and a stable root ID. The origin is at ground center and exports as Y-up. For a moving hinge supply the intended pivot in that part's local transform and test it in-engine. Pass pack-approved sRGB swatches for `steel`, `sea` and `sand`. Give each model an explicit exported triangle limit. The library contains `ladder-stand`, `shop-bench`, `shed` and `character-blockout` families. The latter is an unrigged blockout intended for a later rigging hand-off.

From the repo root use the modelling executable selected by the probe. Example for macOS.

```sh
blender_exec=/Applications/Blender.app/Contents/MacOS/Blender
role_assets=harness/skills/ga-assets/modeling
"$blender_exec" -b -t 4 --factory-startup --python-exit-code 2 \
  --python "$role_assets/scripts/build_asset.py" -- \
  "$role_assets/examples/shop-ladder.json" .ga-tmp/shop-ladder --views 320

node harness/cli/ga.mjs assets import "$package_dir" .ga-tmp/shop-ladder/shop-ladder.glb \
  --kind model --license own --source-kind made --author "Your studio"
node "$role_assets/scripts/contact-sheet.mjs" .ga-tmp/shop-ladder .ga-tmp/shop-ladder/contact.png
```

Repeat with `workshop-bench.json` and its own output directory. The ladder uses a stepped silhouette with timber treads and an open front. Its target is 0.83 × 0.72 × 1.29 m and at most 120 triangles. The workshop bench uses three separated slabs and one crossbar at 1.43 × 0.49 × 0.60 m and at most 96 triangles. Both are original workshop prop studies; place them in the scene for a camera check.

The build emits a meter bounds measurement, triangle count and eight matching views. The material row shows the applied swatches in the selected pack's flat-color style. Use real lit albedo/texture views when the pack has texture maps. The clay row helps expose proportions and protrusions. Load the actual imported GLB in the game camera to inspect placement, scale and clipping. For lower-resource hosts use the same bounds, pivot, budget and orbit evidence on open pack geometry or a code-built 3D renderer scene.
