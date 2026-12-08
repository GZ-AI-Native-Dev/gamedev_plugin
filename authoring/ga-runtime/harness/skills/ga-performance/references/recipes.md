# Rendering and loading recipes

| What the measurement shows | Change to try | Replay after the change |
| --- | --- | --- |
| Heavy opening assets | Give the opening a small art set. Split later scenes, resize oversized source images, and pack frequently drawn sprites on a shared atlas with padded gutters. | Cold start, first visit to the deferred area, sprite edges at phone DPR |
| Heavy opening JavaScript | Split later features using dynamic imports. Import the engine pieces this scene uses. Warm a frequently needed module during a quiet moment if its first use hitches. | Cold start and first use of the split feature |
| Slow audio startup | Keep the first responsive cue small and available after the browser's user gesture. Decode music and longer audio after the opening or stream it. Preload a ceremony cue shortly before the game needs it. | First click or tap, first ceremony, mute and resume |
| Too many draw calls | In a batched 2D renderer, keep sprites that share a texture and blend mode together. In a 3D renderer, share materials, use `InstancedMesh` for repeated geometry and combine static objects by spatial chunk. | Same crowd or particle burst and camera framing, including shadows |
| Too many submitted instances | Cull by spatial chunk and use lower levels of detail in the distance. Limit particles that pile up outside the action. Build the silhouette and impact at the camera's usual distance before flattening distant detail. | Busiest shot and a camera pan to check where detail switches |
| Too much texture memory | Resize textures to the visible pixel footprint. Use KTX2/Basis with a GPU-compressed upload format where supported. Dispose unneeded textures and render targets and verify their storage leaves the resident inventory. | Cold opening, repeated scene switches, and the same close-up |
| Uneven frame times | Use the trace to find the longest frame's work. On the CPU, pool recurring effects, avoid large synchronous tasks, and update off-screen work less often. For drawing cost, try lower shadow resolution, fewer passes or a smaller render buffer. | Same action and effect on both profiles, alongside the original visual target |

## Replay the expensive decision

Record a short input trace where the visible scene is busiest. In a stockroom, include a delivery,
simultaneous restocking and the closing result. Compare the same trace before and after a graphics
change. Save the device, rendering path, viewport, locale and motion setting. Record which frame
improved and check that both runs resolve the same state and rewards.

## 3D renderer counters

Publish a small snapshot after drawing each frame. With more than one render pass, set `renderer.info.autoReset = false`, reset the info once before the complete frame, and read `renderer.info.render.calls` afterward. For a normal single-pass renderer, read it right after `renderer.render(scene, camera)`. [3D renderer WebGLRenderer.info](https://threejs.org/docs/pages/WebGLRenderer#info)

For opaque instanced meshes, wrap the render and shadow callbacks where the meshes are created. Keep a ledger of live texture allocations where the renderer or asset loader allocates and disposes them. [3D renderer render and shadow callbacks](https://threejs.org/docs/pages/Object3D.html#onBeforeShadow)

```js
renderer.info.autoReset = false;
let instances = 0;
let textureBytes = 0;
const allocations = new Map();
let perf;
window.__GA_PERF__ = () => perf;

function watchOpaqueBatch(mesh) {
  for (const hook of ['onBeforeRender', 'onBeforeShadow']) {
    const previous = mesh[hook];
    mesh[hook] = function (...args) {
      previous.apply(this, args);
      instances += this.count;
    };
  }
}

function setTextureAllocation(key, bytes) {
  textureBytes += bytes - (allocations.get(key) ?? 0);
  if (bytes) allocations.set(key, bytes);
  else allocations.delete(key);
}

function draw() {
  renderer.info.reset();
  instances = 0;
  renderer.render(scene, camera); // Or run the complete composer here.
  perf = { drawCalls: renderer.info.render.calls, instances, textureBytes };
}
```

Call `watchOpaqueBatch(mesh)` once per opaque batch. Count actual submitted instances for custom geometry and extra passes, including two-sided transparent draws. Update `setTextureAllocation` after upload, resize and disposal. Use a shared key for each reused GPU allocation and pass zero on disposal. Avoid traversing the scene every time the sampler calls. [3D renderer InstancedMesh](https://threejs.org/docs/pages/InstancedMesh)

For an uncompressed RGBA8 texture, add `width × height × 4` bytes for every allocated mip level, face and layer. A full 2D mip chain adds about one third. A block-compressed texture uses the upload format's byte count per block for each level, including small levels rounded up to one block. Include color and depth targets and account for their actual formats and samples. Estimate from decoded or GPU format dimensions. Disk size measures the download, while `renderer.info.memory.textures` counts textures. [3D renderer texture memory](https://threejs.org/manual/pages/textures.html#memory-usage)

Choose a GPU compression format supported by the renderer and verify the decoded fallback. If the format or rendering scale changes the composition or what a player sees, capture the updated desktop and phone opening in both locales, plus a mid-play and result frame for review. [3D renderer KTX2Loader](https://threejs.org/docs/pages/KTX2Loader.html)
