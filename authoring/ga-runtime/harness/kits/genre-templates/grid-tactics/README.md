# Grid tactics

Move two surveying rovers and take a fix with both sightlines before the rolling screen settles. Read the terrain and the marked screen destination, then spread the rovers enough to form a usable triangle.

| Theme | Art direction | Rule differences |
| --- | --- | --- |
| Quarry Sightlines | Flat Vector | Quarry berms, raised stands and mixed terrace layouts |
| Glasshouse Fix | Cozy Pixel | Taller nursery benches change when a raised sightline can clear them |
| Archive After Dark | Monochrome Dither | A tighter crossing-angle requirement and new shelving layouts |

Use the marked world tiles with pointer, touch or keyboard focus. Clicking the active rover holds it in place. Select the marker to attempt a fix or skip the current site. Retry repeats the seed. `?lang=en` or `?lang=zh-CN` selects the opening language. `?seed=17` chooses a different deterministic shift.

Serve the default from its authored template. From the repository root, use `node harness/cli/ga.mjs serve harness/kits/genre-templates/grid-tactics`. The family-local authoring commands build the default under workspace scratch or emit a variant.

```sh
node harness/kits/genre-templates/grid-tactics/materialize.mjs --sync-default
node harness/kits/genre-templates/grid-tactics/materialize.mjs glasshouse .ga-tmp/my-glasshouse
node .ga-tmp/my-glasshouse/build-rules.mjs --check
```

The paired files under `themes/` and `rules/` control copy, palette, scenery and valid geometry. See [survey rules](design/survey-rules.md) for the map glyphs and [environment card](env-card.md) for headless use.
