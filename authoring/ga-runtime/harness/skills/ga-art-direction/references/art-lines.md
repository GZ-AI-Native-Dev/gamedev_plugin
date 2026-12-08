# Art lines

Hosts differ: some can only write code, some can download, some can generate images or video.
The harness runs on all of them, so the art has three lines that must reach **the same bar** (the
style frames, the polish loop, the world gate, the independent art review). Run
`npx ga assets lines` to see what this machine offers, add your host's own image or video tool
if it has one, pick a line in `design/art.md` with reasons, and declare it in `ga.json` as
`"art": { "line": "code" | "open" | "gen" }`. `ga assets check` then rejects assets from outside
the declared line.

| Line | Available when | Best at | Ceiling and its fix |
|---|---|---|---|
| **code** | always | procedural worlds, geometric or print stylisation, instruments and objects that change shape with state | reserve detail for one playable area and build distinctive, animatable actor silhouettes at play scale |
| **open** | verified assets are available locally or can be downloaded | coherent animated casts, modular 3D or 2D kits, textures, fonts and sound | fit one family to the camera and match palette, outline, pivots, key light and receiving surfaces before importing more |
| **gen** | the host has image or video generation, or a configured API key (`ga assets gen … --yes`) | original target images, key art, cast, landscapes and props in a precise style | derive assets from one hero anchor and plan the separate layers or poses needed for grounded interaction |

Lines combine: the line names the main source and allows the sources before it (gen allows open
and code; open allows code). Whatever the line, the world, UI, motion and effects stay in code so
they follow the game state.

Start with the allocated style and dimension. Choose the shipping line after placing the hero,
target prop and ground together at play scale. Gen serves that target. Specify the material,
edge treatment, values, proportions and camera before prompting. Generic painterly realism,
glossy concept-art lighting and stock fantasy styling require an explicit allocation. If a
tool cannot provide consistent poses, transparent layers or usable perspective, use an authored
part rig or a compatible open family. Keep one lighting and material design across sources.

## Code line

Follow `code-art-craft.md` in full: value plan, ramps, light every object, seeded texture, parts-kit
characters, eased motion, UI from the world's materials. Generate from the game's own data so one
generator yields many variants.

Paint the chosen target at final camera scale before expanding the procedural system. Start
with three depth planes, distinct lit and shadow faces, an inhabited focal cluster and one
interaction prop with working parts. Use a parts kit where actor silhouettes differ in
proportion and pose. At map scale, switch presentation to a site view or a brief camera
push for decisive beats so a worker, rider or resident can perform the action on screen.
Bake static shading and seeded texture. Spend the interactive render budget on the actor,
the object and their consequences.

### Draw and animate the allocated style

Prototype one idle loop and one playable verb with the renderer. Each row can start with
authored geometry, sprites or shaders and use generated files only where the slice calls for them.

| Style | Draw it | Animate it |
|---|---|---|
| `ink-wash` | Cache seeded bristle strokes and sparse washes on paper. Use hard dark silhouettes at contact points and wet edges on distant layers. | Stretch fish shadows with the current. Let a cast draw a tapering arc followed by ripples and a spreading wash where the lure lands. |
| `low-poly` | Build broad faceted forms with flat normals, bevel only close props, and separate buildings by roof silhouette and value. | Run miniature traffic along ground curves and move water along the terrain. Push the camera toward the affected block when a levee breaks. |
| `paper-cut` | Stack cut silhouettes, reserve one light direction for offset shadows, and keep tabs or seams visible at joins. | Rock upright figures on planted bases, flip folded markers around their hinges, and unfold a route as its pieces move. |
| `pop-comic` | Use ink contours, high-contrast spot colours and halftone patches clipped to planes. Keep the deciding prop legible at the panel edge. | Show quiet gesture loops in the scene. At contact, hold a strong silhouette, then move a crop or a burst of action lines toward the consequence. |
| `pixel` | Draw at a fixed internal resolution with nearest-neighbour scaling, aligned pivots and short hand-authored sprite loops. | Offset idle cycles between actors. Key distinct anticipation, contact and recovery poses, with grid-aligned one-shot effects and sparse moving weather. |
| `neon-vector` | Render thin geometric paths, junctions and instrument grids. Reserve bright strokes for active components and signals. | Move pulses along the actual powered branches, update the scope trace, and show a short burst at the connection that completes the circuit. |
| `crt-vector` | Use sparse phosphor lines, a dark field and limited trace persistence. Keep scan effects behind readable silhouettes. | Let selected shapes travel on strong arcs and draw linked effects along the activated paths. A global scan overlay alone gives no action feedback. |
| `noir-ink` | Build with black masses, negative space and one accent for decisive objects. Use hatching for intermediate values. | Shift heads and hands against stable backgrounds. Cut on the look to a document turning, then land the accent on the evidence. |
| `voxel` | Assemble chunky colour-coded blocks with clear lit and shadow faces. Group repeated geometry by material. | Carry individual packets through pipes and along conveyors, with a visible local plume or block displacement at each process transition. |
| `blueprint` | Draw measured line weights and dimension marks over a restrained grid. Make loaded members readable by width and value as well as colour. | Update load paths as weights move, interpolate flex under load, and stage failure at the first joint that gives way. |
| `clay` | Use rounded meshes, rough diffuse shading, soft contact shadows and subtle mould or fingerprint variation. | Step character poses on twos, plant the feet, and use a volume-preserving squash and recoil at the hand or object contact. |
| `cel-shaded` | Use two or three discrete light bands, crisp silhouettes and restrained outlines. Read silhouettes before adding effects. | Show readable body arcs, short impact holds and a recovery pose. Let the camera follow the action while keeping the target and landing point in frame. |
| `bioluminescent` | Draw translucent membranes and dark water with small emission masks keyed to active cells. | Drift cells along currents and make emitted particles trace a defence or attack. Confine the brightest bloom to contact. |
| `motion-graphics` | Build modular geometric shapes with clear beat accents, active areas and hold states. | Change scale and alignment on the beat; animate timing feedback on the played object and settle back to a readable next beat. |
| `woodcut` | Cut lights out of dark shapes with directional marks. Use a short ink palette and keep the visible grain aligned to each surface. | Move rain and wind along the direction of the cuts. When tools make contact, shed chips along the stroke and show the cut deepening. |

Give quiet layers separate rhythms. Put input acknowledgement at the point of contact, finish
the response in the same view, and retain a still pose or shape cue under reduced motion.

## Open line

1. Start with the [open asset families](open-sources.md). Recheck the exact release you choose,
   including the licence and notices in the archive. Use terms that allow commercial distribution
   and adaptation. Follow attribution and any share-alike obligations for the asset and its
   adaptations. Pass on NC, ND and unknown licences.
2. Assemble one play-scale scene with the actual character, ground, interactable and HUD.
   Prefer a single family for each recurring group of actors and props. Keep silhouettes distinct
   and align frame pivots so each actor stays grounded through its animation cycle. Prove one
   idle and action cycle in the chosen camera. A lone background texture or emblem leaves
   the cast, world materials and choreography to the code line.
3. Use the [Canvas art pass](../kit/README.md) for sprite palette ramps, one outline width,
   directional key and ambient fill, and contact shadows. Use the art bible's colours and lighting
   in the 3D scene materials and light rig. When using a photo as an ornament, isolate its
   motif and translate its edges and values into the receiving material. Check the join at
   100% before committing to the source family.
4. List every shipped file in `game/assets/manifest.json`. The top-level `kind` describes the
   medium, such as `sprite` or `model`. Set `source.kind` to `pack` for an asset pack or `reuse`
   for reused open-source material. Set `source.url`, `source.author` and `source.license`.
   Record actual file pixels under `size` for PNGs and put intended display size in the asset
   plan. Add required attributions to the workspace root `THIRD_PARTY_NOTICES.md` and ship required upstream licence texts.

### Import a downloaded file

The fetch helper in `harness/cli/lib/assets-fetch.mjs` is available to the CLI adapter. Its contract is
`fetchAsset(pkg, { url, license, author, out?, kind?, sourceUrl?, sourceKind? })`, where `pkg`
comes from `loadPackage(gameDir)`. It returns `{ file, entry }`. The intended CLI argument order
is `ga assets fetch <url> <game-dir> --license <id> --author <name>`.

Give it a direct file URL. For publishers that serve files from a CDN or with an opaque URL,
use `sourceUrl` for the publisher's asset page and `out` for a path relative to `game/assets/`.
When `kind` is omitted, it is inferred from the extension. Supply it for an unfamiliar extension
or to identify a transparent character PNG as a sprite. The helper checks the declared licence, downloads the
file and adds its manifest entry without replacing existing files. The caller checks the
publisher's rights and records the applicable credit. For archives, unpack outside the playable
package and import only the selected runtime files, recording the parent pack's provenance.
Run `node harness/cli/ga.mjs assets check <game-dir>` after imports.

### Prepare runtime files from local sources

The local importer reads files under your control. A known open licence needs `--author` and the publisher's `--source-url`. For your own artwork, use
`--license own`. A source already listed under `game/assets/` keeps its existing provenance.
Record required credits and notices before importing a third-party asset.

```sh
node harness/cli/ga.mjs assets import yard ./source/signals.png --kind atlas --grid 2x2 --recipe ./source/signals.json --license own
node harness/cli/ga.mjs assets import yard ./source/lever.glb --recipe ./source/lever.json --license own
node harness/cli/ga.mjs assets import yard ./source/relay.wav --license own
```

| Source | Recipe and runtime output |
|---|---|
| Transparent PNG or WebP | Use `--kind atlas` with `--grid COLSxROWS` or a recipe's `grid` and optional row-major `names`. For a packed atlas use `frames` with `name`, `rect: [x, y, width, height]` and optional `pivot: [x, y]` per frame. Without an atlas, one source produces one sprite. |
| GLB with embedded resources | Choose `codec: "meshopt"` (default) or `"draco"` and `maxTexture` (default 1024). The GLB goes through the model optimizer deduplication, texture resize and compression. It ships with a parts report including node parent indices and local and world pivots. Configure the matching decoder in the game loader. |
| WAV, Ogg, MP3, FLAC, M4A or AAC | `ffmpeg` trims silence at the ends, preserves pauses inside the cue and writes 48 kHz PCM WAV. Recipe keys `lufs`, `truePeak` and `silenceDb` default to −18 LUFS, −2 dBTP and −50 dB. Brief cues without measurable integrated loudness use true-peak normalization. The manifest records the measured result, including audio limited by the peak ceiling. |

Transcribe the [art-kit recipe](../kit/README.md) from the approved art bible into
`design/art-import.json` and use the recipe's `swatches` to match source colours to material
ramps. An explicit `art` object in a recipe takes precedence. With neither configuration, the
import preserves source colours. The default frame pivot is bottom centre in source-cell
pixels. Set a shared `pivot` in the recipe or a per-frame pivot in packed atlases. The manifest
reports the pivot in output pixels after cropping and transparent padding. Divide it by
the output dimensions for a `phaser` origin.

`game/assets/manifest.json` links each runtime file to an `imports` record with the original
file's SHA-256, provenance and recipe. Source files outside the game stay there. The
aggregate `qa/asset-import/index.html` shows frames and pivots, model wireframes and parts
reports, and playable audio. An identical import reuses the checked files. Run the existing
assets check and try the files in the target camera at play scale.

For a host-generated hero image, declare the `gen` art line and import it with
`--from-gen --anchor`. Include the actual `--provider`, full effective `--prompt`,
`--license`, `--terms-url` and a generation timestamp with time zone in `--at`. Import each derivative with
`--from-gen --derived-from <hero path relative to game/assets>` and its own generation
provenance. The hero must be the package's sole generated anchor. The import reads files
already created by the host and works without generator credentials.

Raster imports use the same the automated verification browser as the gates. Model imports use
`@gltf-transform/core`, `@gltf-transform/extensions`, `@gltf-transform/functions`,
`meshoptimizer`, `draco3dgltf` and `sharp`. They can be installed in a separate local dependency
directory pointed to by `GA_ASSET_TOOLS`. Audio needs `ffmpeg` on `PATH` or
`GA_ASSET_FFMPEG` set to its executable.

## Gen line

1. **Make one hero anchor.** Start from the frozen visual target and generate the protagonist
   or key-art frame. Specify camera elevation, proportions, shape language, material ramps,
   key direction, ambient colour and output dimensions. Ask for transparent output for cutouts.
   Place the candidate in the scene at gameplay zoom, iterate on its weak points, then freeze the
   selected file with `anchor: true`.
2. **Derive the set from the frozen image.** Attach it to image-to-image requests and specify
   only what changes per output. With a text-only generator, reuse the full frozen anchor prompt
   and append the requested change. Generate related props or poses together as a kit sheet with
   clean gutters and consistent pivots. Slice and preview at play size. Give each design a cell
   of at least 128 × 128 pixels before downsampling. Author one facing and mirror at runtime where costume,
   equipment and lighting permit. Keep the still plate, near occluders, actor, moving prop and
   state-dependent light separate. Request or author planted idle, action and reaction poses
   with matching contacts. Composite them before generating more backgrounds.
3. **Stage generated video against game events.** Use the anchor as the visual reference and
   describe the first pose, motion beat and final pose. Keep clips short, locally bundled and
   compressed. Give each clip a still fallback and let the runtime drive timing, HUD, outcome and
   player input. Extract a loop into frames if it must respond to a character state, and verify
   the seam and frame timing. The rules and headless runner stay independent of media playback.
4. **Ship the chosen files.** Export into staging first, check alpha, frame pivots, consistency
   and play-scale legibility, then copy only approved outputs into `game/assets/`. Use only
   original designs and cleared inputs. Keep real people, trademarks and identifiable commercial
   game designs out of the prompts. The browser should load all approved files from the package.

### Use the current host

| Host | Workflow |
|---|---|
| Session with a built-in image tool | In a session that exposes `image_gen`, ask it to generate the anchor using the built-in tool. Attach the saved anchor for image edits and derivatives. Copy the selected result from the path reported by the tool (the image CLI’s tool instructions use `$CODEX_HOME/generated_images/` by default) to the game workspace. [Built-in image tool instructions](https://github.com/openai/codex/blob/main/codex-rs/skills/src/assets/samples/imagegen/SKILL.md) |
| Session with image and video tools | Use the session’s image tool for the anchor and image-to-image variants. If media tools are deferred, look them up by capability and follow their returned schemas. Give the video tool the anchor or an anchor-derived start pose and the motion brief. Check the tool's credit prompt, then save the returned files to the authorized workspace; download through the host if it returns an artifact link. [Media tool reference](https://cloud.tencent.com.cn/document/product/1831/137062), [Tool availability notes](https://www.workbuddy.ai/docs/cli/release-notes/v2.152.0) |
| Session without a media tool | Use the open or code line. When the project calls for gen, use an already configured media connector, or generate in an authorized media host and hand off the selected files with their actual provider, prompts, terms and anchor path. The builder can assemble, animate and verify those files locally. [Connector setup](https://code.claude.com/docs/en/mcp) |
| API fallback | The CLI image adapter uses `OPENAI_API_KEY` and requires `--yes` for paid calls. Generate the anchor with `node harness/cli/ga.mjs assets gen <game-dir> --out hero.png --kind sprite --prompt "<anchor prompt>" --yes`. Pass `--derived-from hero.png` for each derivative. This adapter prepends the anchor's recorded prompt to the derivative request. |

Use `codex -i path/to/hero.png` or `codex exec -i path/to/hero.png "…"` to attach an image.
Check what your session exposes before committing to a video deliverable. [Command reference](https://developers.openai.com/codex/cli/reference/).

### Generated manifest entries

Append to the existing version 1 manifest. Paths, including `derivedFrom`, are relative to
`game/assets/`. Every generated file has `source.kind: "generated"` and the actual provider,
the full effective prompt, and the applicable terms under `source.license`. Include a terms URL
and generation date in the provenance. Record the real file dimensions for PNGs. Use one
`anchor: true` entry and point each generated derivative directly at that file, even if a kit
sheet or video was an intermediate. Record intermediates in the production notes when they
stay outside the shipped package. Apply the terms covering
your provider, plan and account. [Example provider terms](https://openai.com/policies/terms-of-use/).

```json
{
  "version": 1,
  "assets": [
    {
      "path": "cast/courier.png",
      "kind": "sprite",
      "size": { "w": 256, "h": 256 },
      "anchor": true,
      "source": {
        "kind": "generated",
        "provider": "<provider that generated this file>",
        "prompt": "Original courier, three-quarter view, canvas jacket, blue-grey ramp, amber key from upper left, transparent background.",
        "license": "<terms that apply to this file>",
        "termsUrl": "https://example.org/actual-provider-terms",
        "at": "2026-11-30T12:00:00Z"
      }
    },
    {
      "path": "cast/courier-lift.png",
      "kind": "sprite",
      "size": { "w": 256, "h": 256 },
      "derivedFrom": "cast/courier.png",
      "source": {
        "kind": "generated",
        "provider": "<provider that generated this file>",
        "prompt": "Match the attached courier anchor's camera, canvas jacket and light. Change only the pose to a two-handed parcel lift, feet on the original baseline. Transparent background.",
        "license": "<terms that apply to this file>",
        "termsUrl": "https://example.org/actual-provider-terms",
        "at": "2026-11-30T12:05:00Z"
      }
    }
  ]
}
```

A shipped clip uses `kind: "video"`. Its generated fallback still gets its own
`kind: "background"` or `"sprite"` entry with the same anchor. Run
`node harness/cli/ga.mjs assets check <game-dir>` and inspect the files in the running scene. Check the
actual anchor target and look consistency in the art review.
