# Tower defense

| Theme | Activity | Style |
| --- | --- | --- |
| `default` — **Chaffline** | Keep chaff and clods out of a grain elevator | Flat Vector |
| `parcel` — **Last Belt** | Route barcoded and hand-keyed parcels before dispatch | Cozy Pixel |
| `quarry` — **Grit Shift** | Lift fines and screen oversize stone before loadout | Bold Comic |

Start on the upper bend. Fit a station, then run the belt. Each station serves one type of load, one piece at a time. Short arrival gaps can overwhelm even the right tool. Use the next load's two lane traces, compare local coverage, and choose whether to extend an existing station or install another. Your parts carry over and each wave pays a fixed grant. The challenge ends after nine waves with a catch target and one-click retry.

```sh
node harness/cli/ga.mjs serve harness/kits/genre-templates/tower-defense
node harness/kits/genre-templates/build.mjs tower-defense parcel .ga-tmp/my-parcel-yard
node harness/cli/ga.mjs init .ga-tmp/my-quarry --id my-quarry --title "Grit Shift" --template tower-defense --theme quarry
```

Use touch, mouse or Tab and Enter. Hover or focus a fitting or upgrade to see the track it can reach. Escape pauses or resumes. Add `?lang=en` or `?lang=zh-CN` to choose the opening language. Add `?seed=17` to reproduce a load schedule and route. `?fast=1` skips staged motion during scripted input.

## Make a variant

Copy `theme.json` to `themes/<name>/theme.json` and `rules/default.json` to `rules/<name>.json`. Keep the top feed and the first machine role compatible in the scripted opening. The paired rules files describe tool prices, ranges, cycles, paths, initial waves, grant schedules and catch targets. The renderer has three yard types defined by the existing themes. Apply a 2D style pack and use the bilingual copy table to name the site, materials, tools and signs.

To build the default under workspace scratch, run `node harness/kits/genre-templates/tower-defense/materialize.mjs --sync-default`. Use its `--check` to validate all themes, or run `node <generated-package>/build-rules.mjs --check` to verify compiled rules in a materialized package. The [environment card](env-card.md) describes actions, rewards and public observations.
