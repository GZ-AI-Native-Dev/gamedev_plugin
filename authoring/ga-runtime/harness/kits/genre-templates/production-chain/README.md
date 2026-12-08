# Production chain

Link a feeder, a processor and a buyer at their ports, then run the line. Shift the routes before packed stock clogs the shared rack. The last pickup settles the profit goal and offers a retry.

| Theme | Domain | Style pack |
| --- | --- | --- |
| default · Switchback Quarry | Limestone aggregate production | Flat Vector |
| alder-press · Alder Press | Orchard juice production | Cozy Pixel |
| night-edition · Night Edition | Print finishing | Bold Comic |

```sh
node harness/cli/ga.mjs serve harness/kits/genre-templates/production-chain
node harness/kits/genre-templates/build.mjs production-chain alder-press .ga-tmp/press
node harness/cli/ga.mjs env harness/kits/genre-templates/production-chain
node --test harness/kits/genre-templates/production-chain/template.test.mjs
```

Choose English or 中文 in the top corner, or add ?lang=en / ?lang=zh-CN. Add ?seed=17 to change the order book. Retry keeps the seed. The floor clock runs a tick without changing a connection.

Create a variant with themes/<slug>/theme.json and rules/<slug>.json. Keep the control IDs stable. Author three pickups with an initial single-buyer order. Change lot costs, capacities, receipt values and stage rates together. World art supports quarry, orchard and print scenery and uses the style palette. The maintainer build from `build.mjs --sync-defaults` includes local compile inputs. Run the generated package’s `build-rules.mjs --check` to check those files against `game/rules.js`.

See [the line design](design/design.md) and [the capability card](env-card.md).
