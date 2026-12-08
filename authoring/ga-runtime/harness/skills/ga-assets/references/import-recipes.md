# Asset import recipes

The recipe is a JSON file passed to the existing CLI. Each import adds an `imports` record to `game/assets/manifest.json` with its source digest, recipe, provenance and output paths. Each output has a digest and `parentAsset` matching that record. When converting a listed asset, the record has `sourceAsset` and each output points back with `derivedFrom`. Generated image sets retain their single hero link. Imports write immutable bundles under `game/assets/imported/<id>/`. A repeat checks the output and preview file digests before reusing a bundle.

## Rigged GLB

```json
{
  "codec": "meshopt",
  "maxTexture": 512,
  "clips": { "RestPose": "idle", "PickUp": "pick-up" },
  "previewClips": ["idle", "pick-up"],
  "attachments": {
    "right-grip": { "node": "Hand.R", "translation": [0, -0.07, 0.03] }
  },
  "pivots": {
    "ground-contact": { "node": "Body", "translation": [0, -0.8, 0] }
  },
  "colliders": {
    "body": { "node": "Body", "shape": "capsule", "size": [0.22, 0.85] }
  }
}
```

- GLB uses glTF coordinates. `meshopt` is the default and `draco` is also supported. Install the matching browser decoder beside the runtime and carry its licence. Import reads authored skins and animation channels. Create and retarget the rig in your authoring tool.
- `clips` maps exact authored names to unique lowercase slugs. Clip names outside the mapping keep their authored names. `previewClips` selects up to six runtime names. By default the preview samples the first four clips with duration, at start, midpoint and last key time. Static models get a rest view. Inspect the complete action in gameplay when timing matters.
- Marker recipes name exact, unique nodes in the default scene. On a skinned model, attachments target joints. Each marker is an empty child node with a local `translation` and an optional unit quaternion `rotation` in `[x, y, z, w]` order. Defaults are identity. The marker follows its parent as clips play. Author the carried asset to fit its own grip origin and mount it with local identity. Use gameplay to check reach and contact. A pivot specifies an origin in the node's local space for the engine to use. The importer keeps the mesh's authored transform. Collider sizes are local `[width, height, depth]` for boxes, `[radius]` for spheres, and `[radius, cylinderLength]` for Y-up capsules. The consumer turns these into its physics engine's shapes and applies the relevant world transform and scale.
- The manifest model entry points to `parts.json`. This records clip names, durations and channel counts, skins and joint indices, texture sizes, node transforms and marker definitions. Use IDs from `extras.gaAsset` or the node index for lookup. 3D renderer exposes glTF extras in `node.userData`.
- To import a GLB with external images, add a `resources` object mapping each exact relative image URI to its lowercase SHA-256. Place those images at their URI paths beside the GLB. Use PNG, JPEG or WebP and include the image rights in the source provenance. Bytes and paths are verified and textures are embedded in the output. Geometry buffers must be embedded in the source. Example recipe entry `"resources": { "Textures/colormap.png": "<64 lowercase hex digits>" }`.
- The local review directory holds PNG contact sheets for four material views, four neutral clay views, and a joint and marker overlay on sampled poses. The HTML index also links the original per-model mesh diagram.

## Sprite sheet

```json
{
  "frames": [
    { "name": "idle", "rect": [0, 0, 64, 64], "pivot": [30, 56] },
    { "name": "cast", "rect": [64, 0, 64, 64], "pivot": [19, 56] }
  ]
}
```

Pass `--kind atlas` with a transparent PNG or WebP. Use `grid` such as `"4x2"` and optional `names` for equal cells in row-major order, or author explicit `frames`. Pivots are pixel coordinates relative to each source frame. A recipe-level `pivot` supplies a fallback. After trimming, use each output entry's `size` and `pivot` when placing it, including an anchor that lies outside the trimmed image. For `phaser`, divide its pixel pivot by `size.w` and `size.h` before `setOrigin`.

## Audio

```json
{ "loop": { "start": 0.25, "end": 4.25, "crossfade": 0.12 }, "lufs": -18, "truePeak": -2 }
```

Audio uses `ffmpeg` from `PATH` or `GA_ASSET_FFMPEG`. One-shots trim leading and trailing silence and retain internal pauses. A loop uses `[start, end)` in source seconds, snapped to 48 kHz PCM samples. The source must continue through `end + crossfade`. The equal-power crossfade mixes that continuation into the beginning at the original duration. The resulting WAV loops from sample zero to its end. The entry records the exact sample points, crossfade length and measured loudness and true peak. The loop uses constant gain to preserve the blend. Choose a matching beat or ambient texture around the seam and listen to multiple repeats.

## Platform limits

```json
{
  "desktop": { "bytes": 2000000, "triangles": 30000, "joints": 120, "textureEdge": 1024 },
  "mobile": { "bytes": 800000, "triangles": 8000, "joints": 64, "textureEdge": 512,
              "decodedTextureBytes": 1048576, "decodedAudioBytes": 1000000 }
}
```

Put platform limits like these in `design/asset-budgets.json` or in the recipe's `budgets` field. Limits are checked per imported bundle on every named platform, using the stricter limit where the package and recipe both specify it. An exceeded limit fails the import before the manifest changes. Any platform may set one or more of these limits.

| Field | Measured quantity |
| --- | --- |
| `bytes` | Sum of shipped files in the bundle, including metadata and the legacy model thumbnail. |
| `triangles`, `drawCalls` | Default-scene triangles, including instances, and primitive count as a base draw-call estimate. |
| `textureEdge`, `texturePixels` | Largest edge in pixels and total base-level texels, including output sprites. |
| `decodedTextureBytes` | Four bytes per base-level texel, excluding mipmaps and renderer allocations. |
| `joints` | Distinct skin joints in the model. |
| `spritePixels` | Total output raster pixels after trim and padding. |
| `decodedAudioBytes` | PCM frames × channels × four bytes, for a float playback buffer. |

Test aggregate scene cost separately when several assets appear or play together. Device performance also depends on lighting, screen resolution, shaders, animation and how the scene uses the assets.
