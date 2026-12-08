# Choose a look in Game-Anything

Run `ga styles --serve --lang zh-CN` or `ga styles --serve --lang en` and open the local
URL it prints. Play the samples side by side, open one at full size, and copy the pack ID
for your game. The gallery shows packs awaiting visual review with a Preview label.

```sh
node harness/cli/ga.mjs styles --list --json
node harness/cli/ga.mjs styles --question --engine scene --lang en
node harness/cli/ga.mjs styles --deal --engine scene
node harness/cli/ga.mjs init .ga-tmp/my-slice --id my-slice --title "My Slice" --engine scene --style ink-and-paper
node harness/cli/ga.mjs art-check .ga-tmp/my-slice --only style --json
```

The kickoff asks about the look once. Preserve the exact answer and the resulting ID
in the requirements. A suggestion or an explicit option stays fixed. “Surprise me”
draws from compatible packs and records the deal in `.ga-tmp/style-history.json` so a
subsequent deal prefers a pack used less recently. With one eligible pack, the draw
repeats. An explicit choice uses the pack ID directly and leaves the draw history alone.
The CLI prioritizes approved packs when they are available for that engine.

For a reference image, describe the cues you can actually see. Run
`ga styles --match cues.json --engine 3d` using the format below. Style and dimension
help rank compatible packs. Palette roles supply the overrides. Save only the returned
`overrides` object to a JSON file and pass it to `ga init --style-overrides <file>`
alongside the matched ID. Record the owner’s reference and confirmed colour changes.

```json
{
  "dimension": "3d",
  "style": "cel-shaded",
  "colors": { "accent": "#bd5034", "surface": "#f4e2ac" }
}
```

The gallery and `ga styles --list --json` list the current packs, compatible engines and
review status. Keep sample captures and pack-cited reference frames in local evidence.

Each `pack.json` records the bundled asset family, file URLs, SHA-256 pins, authors and
licences. Material, motion and audio choices live alongside the tokens. Fonts and recordings
carry the licence texts they require. Fonts load locally and Chinese glyphs fall back to the
device's CJK font. 3D sample manifests record their pinned rendering and asset-loader modules.

## Apply a pack

A browser template installs `game/style-pack/` and fetches the chosen files into
`game/assets/style-<id>/`. It records the source, licence and checksum for each
asset. An explicit `--style` applies that pack. With no explicit choice, the
engine's default pack is applied. Use the pack's role names from `tokens.css`
for layout and UI and from `tokens.mjs` for the world. `recipes.mjs` provides
Canvas dither, ink-edge and motion helpers. `engines.mjs` maps the same tokens
to `phaser` Graphics and text, and to 3D renderer light and materials. Keep the supplied
kit styles intact.

| Use | Class |
| --- | --- |
| Action | `ga-button` |
| Grouped information | `ga-panel` |
| Speech | `ga-dialogue` |
| Brief contextual hint | `ga-tooltip` |
| Meter or tally | `ga-hud` |
| List of actions | `ga-menu` |
| Item or card-battler object | `ga-card` |
| Brief result or feedback | `ga-toast` |

World hotspots may use spatial placement. Keep the input on an illustrated prop or
character, with text and focus states from the kit. Use pack palette roles and the
browser's reduced-motion setting to render feedback. Document exceptions for an
owner's image through the approved palette overrides.

For an offline or proxied workstation, place each downloaded file in
`.ga-tmp/style-assets/<sha256>` or point `GA_STYLE_ASSET_CACHE` at your local pinned
directory. The installer verifies every cache hit against its manifest pin and requires
the original remote downloads for missing files. Run `ga styles --check` to validate
all pins, licence entries and glTF dependencies.

## Prepare a visual review

Run `ga art-check <dir> --only style --json` and correct any findings. This diagnostic
covers declared pack and look, kit hashes, raw UI values and visible font, unpinned
assets, and checks against automation-dependent visual behavior. It is part of the
existing art review path for installed packs. Check the first screen and a full
interaction in both languages and viewport sizes yourself. Compare the sample and the
game next to the pack’s cited reference. The review covers controls and world
readability, art direction and whether good play feels rewarding.

For a pack, a fresh independent review supplies the ratings from 1 to 5 and records
the observations. The visual reviewer (the owner or someone they name) must see the visual evidence and approve it before
the pack is marked approved. Capture openings at 1280×800 and 390×844 in `en` and
`zh-CN`, plus mid-play and the result. Save the evidence locally. In
`<id>/review.json` in this directory, record the reviewer, `host`, different `builderSession`
and `reviewSession` values, `sampleDigest` from `ga styles --list --json`, an
`evidence` path, `verdict`, `defects`, and `visualReviewerApproved`. The `ratings`
keys are `silhouette`, `material`, `lighting`, `animation`, `effects`,
`composition`, `palette`, `ui`, `identity` and `life`. Approval requires a mean
of at least 4/5, no individual score below 3 and an empty defects list. Changes to the
pack or shared sample files require a new review of the current digest.
