# Orbital delivery puzzle

**Lantern Lift** runs a courier shift above an inland basin. Shape the flight path with two or three short burns, coast into position and pay the matching cost at the receiver. On the second contract, dropping lower makes the carrier gain on a receiver ahead. The shift ends after the last delivery or when a deadline, the move cap or the hazard field stops the run.

```sh
node harness/cli/ga.mjs serve harness/kits/genre-templates/orbital-puzzle
node harness/kits/genre-templates/orbital-puzzle/materialize.mjs glasshouse .ga-tmp/my-glasshouse
node harness/cli/ga.mjs serve .ga-tmp/my-glasshouse
```

Use `?lang=en` or `?lang=zh-CN` and `?seed=17`. The in-game language switch keeps the same run. `?fast=1` skips chart animations for scripted inputs. Coast advances one tick and Skip advances the larger interval shown on its control. Dock lights up when the receiver is in range and the carrier can pay the capture cost. The chart marks the flight path, the receiving ring and the danger boundary.

| Theme slug | Game | Pack | Domain variation |
| --- | --- | --- | --- |
| `default` | Lantern Lift / 照峡灯运 | Flat Vector | Lodestone courier flights over an inland basin |
| `glasshouse` | Glasshouse Relay / 温室送种 | Cozy Pixel | Seed-pod circulation around a greenhouse spindle |
| `midnight` | Midnight Reels / 午夜胶卷 | Monochrome Dither | Film-reel retrieval around an archive drive |

## Author a setting

Copy `theme.json` to `themes/<name>/theme.json` and copy `rules/default.json` to `rules/<name>.json`. Set the following fields and materialize the new slug.

| File | Adjust |
| --- | --- |
| `theme.json` | Change `id`, `world`, `camera`, the 2D `pack`, and both locale tables. Include a name for every station ID. The goal can interpolate `{total}`. |
| `theme.json` | Set `art.terrain` to `basin`, `greenhouse` or `archive`. Choose `lantern`, `seed` or `reel` in `art.craft`. The chart and controls read the selected kit's semantic colours and type. |
| `rules/<name>.json` | Set field strength, core and hazard radii, chart limit, coast tick, skip interval, capture radius, closing cost, dry mass, exhaust velocity, fuel capacity and circularity tolerance under `physics`. |
| `rules/<name>.json` | Set each station's radius and optional phase relative to a prior station. An empty phase chooses a seeded bearing. `transfer: true` starts at ideal departure lead. `aheadDegrees` supplies an inclusive angular range. |
| `rules/<name>.json` | Link the ordered campaign legs, with seeded cargo bounds, fuel margin, slack in coast ticks and move cap. The first leg starts in an outward window with retro and Skip locked. Keep the first two prompted burns affordable and useful. |
| `rules/<name>.json` | Tune all four generated task tiers under `tasks.tiers`. Author a close pass, an outer transfer, added same-ring phasing, and finally an inward return. Keep the task and action IDs stable for replay compatibility. |

`game/scene.js` and the genre shell are shared across materialized variants. The pack, localized nouns, art slots and numeric rules are compiled separately per variant. Both browser and headless use the same `game/rules.js`. A built copy carries its own inputs in `game/data/` and its own agent baseline.

```sh
package=$(node harness/kits/genre-templates/orbital-puzzle/materialize.mjs --sync-default)
node harness/kits/genre-templates/orbital-puzzle/materialize.mjs --check
node "$package/build-rules.mjs" --check
node --test harness/kits/genre-templates/orbital-puzzle/template.test.mjs
node harness/cli/ga.mjs arena harness/kits/genre-templates/orbital-puzzle --n 8
```

The sample packs and the fictional flight model have separate references in [art direction](design/art.md) and the [field specification](design/field-spec.md). The environment card (`env-card.md` in the built package) documents the public observation, skill, reward and seed ranges.
