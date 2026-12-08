# Fishing survey

Read cover and surface feeding signs, set bait and depth, cast, and land fish by
working the drag. A twitch says wait. A dive says set. Give line when the fish
runs, and take it back when the pull drops. All fish are logged and released.

| Theme | Water | Style pack |
| --- | --- | --- |
| `default` · Redwillow Water | Reed bank and drowned channel | Textured Wash |
| `spillway` · Below Coppergate | Spillway tailrace and quiet steps | Flat Vector |
| `lantern` · Lantern Oxbow | Lily cove and bridge pool | Cozy Pixel |

Run the default from the repository root with `node harness/cli/ga.mjs serve harness/kits/genre-templates/fishing`.
Append `?lang=en` or `?lang=zh-CN` for either locale, or `?seed=17` to replay a trip.
Play with the on-bank controls or Tab and Enter. Decisions advance the remaining
survey time. Pause and language changes preserve the run.

Copy a theme into `themes/<slug>/theme.json` and supply `rules/<slug>.json`. The sites
array assigns the two species to the left and right habitats. Shelter assigns the
wind condition giving the quickest drift at each habitat. Rule data also defines
the quota, line ratings, fight patterns and starting distances. Keep the first
fight a run followed by two landable lulls so the tutorial remains consistent.

```sh
node harness/kits/genre-templates/fishing/materialize.mjs spillway .ga-tmp/spillway
node harness/kits/genre-templates/fishing/materialize.mjs lantern .ga-tmp/lantern
node harness/kits/genre-templates/fishing/materialize.mjs --sync-default
node --test harness/kits/genre-templates/fishing/template.test.mjs
```

Materialized versions include `build-rules.mjs` and the compile inputs in `game/data/`.
See [the capability card](env-card.md) and [the field model](design/rules.md).
