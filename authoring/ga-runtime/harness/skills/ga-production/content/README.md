# Content packs

After the vertical slice, add maps, units, encounters and other playable material through the
same data loader the slice uses. Keep record IDs stable in saves, replays and task definitions.
Each pack is a versioned JSON object with tables keyed by content kind. The Draft 2020-12
schemas resolve shared definitions from [common.schema.json](common.schema.json). Keep the
schema files together when registering them in an editor or JSON Schema validator.

| Workflow | Schema | Content kinds |
| --- | --- | --- |
| Civilization-scale 4X | [strategy-4x.schema.json](strategy-4x.schema.json) | `civilizations`, `regions`, `techs` (technology and civic nodes), `units`, `districts`, `eras`, `victoryConditions` |
| City builder | [city-builder.schema.json](city-builder.schema.json) | `terrainTiles`, `zones`, `services`, `hazards`, `policies` |
| RPG | [rpg.schema.json](rpg.schema.json) | `regions`, `quests`, `npcs`, `dialogue`, `items` |
| Simulation sandbox | [system-sandbox.schema.json](system-sandbox.schema.json) | `parts`, `contracts` |
| Management sim | [management-sim.schema.json](management-sim.schema.json) | `products`, `demandCurves`, `staff` |

## Author and validate

From the harness root, generate a draft, then validate the merged pack with the game's
knowledge map. With a packaged harness install use `node node_modules/game-anything/harness/cli/lib/content.mjs`
from the workspace. The commands exit with status 1 on malformed data or validation errors.

```sh
node harness/cli/lib/content.mjs generate strategy-4x 123 > .ga-tmp/strategy-4x-content.json
node harness/cli/lib/content.mjs validate strategy-4x .ga-tmp/strategy-4x-content.json
node harness/cli/lib/content.mjs validate strategy-4x path/to/game/data/content.json path/to/design/knowledge.json
node harness/cli/lib/content.mjs generate strategy-4x 123 techs
```

The seeds are unsigned 32-bit integers. The template rows have stable IDs and vary tunables,
routes or requirements with the seed. Replace or reconcile the template IDs, locale keys,
citations and numbers with the game's setting and model. Commit the reviewed data used for
play and load the same version from the browser and headless rules. Run an old replay and
a new representative task after each merge. Keep the existing production workflow artifacts
and gate runs alongside this authoring check.

For a single-table edit, the module can validate candidate rows in the context of the full
pack so references into and out of the edited table get checked together.

```js
import { generateContent, generateContentKind, validateContentKind } from './harness/cli/lib/content.mjs';

const current = generateContent('rpg', 123);
const dialogue = generateContentKind('rpg', 'dialogue', 123);
const { ok, problems } = validateContentKind('rpg', 'dialogue', dialogue, current);
```

## Provenance and presentation

Every content row records a `source` (a standard, regulation, manual, textbook, dataset or expert), a precise
`locator`, an accuracy `boundary` and an optional URL. Use the source for the domain rule
represented by the record and review the abstraction separately, including authored game
costs, pacing and simplifications. Dialogue skill checks and physical parameters and targets
have their own provenance. Use `knowledgeTag` for the matching `design/knowledge.json` ID
such as `K1`. The game rules emit action tags such as `K1:follow` on appropriate actions.
Keep the source metadata internal. Resolve all displayed names and dialogue via
`nameKey`, `textKey` and the package's zh-CN and en locale tables.

## Static checks

- **4X.** Research and civic prerequisites form one directed acyclic graph. An era's entry
  requirements come from earlier eras. Unlocks can require research available by their own
  era. The validator checks one civilization per country code, opening loadouts, region
  access along map edges, terrain for districts and structural victory ceilings for each
  civilization. A `district-types` victory counts distinct buildable district IDs.
- **City builder.** Tile adjacency is orthogonal. Starting tiles must be buildable. The
  checker finds usable zone and service sites and measures service range in Manhattan tiles
  as a placement feasibility bound. Supply routing, co-placement restrictions and service
  loads are evaluated in the city simulation.
- **RPG.** Region exits, quest completion nodes, NPC stock and rewards form a reachability
  graph. Access checks assume accumulated quest flags and items and consider both branches
  of each language check. A choice's `to` is its normal or passing destination. The `onFail`
  field leads to the failed outcome or recovery. A null destination or a line with zero choices
  ends the conversation. The verifier checks reference ownership and an exit from each
  dialogue node. Exercise costs, consumables and mutually exclusive outcomes in replays.
- **Simulation sandbox.** Declare the unit, quantity and numeric bounds for each
  parameter and goal. Use a consistent unit for a quantity across the pack. The validator
  checks common quantity–unit pairs, the minimum bill of materials, available parts,
  prerequisites and budget feasibility. Run the game's solver or simulation to verify
  each target. The template contract's target is centered on the ideal series current
  calculated from the seeded voltage and resistance.
- **Management.** Demand points have strictly increasing prices and nonincreasing quantities
  for ordinary demand. Interpret demand by linear interpolation between knots. A product
  needs some positive demand in its price band and reachable prerequisite products. Staff
  capacity and wages are per shift. Schedules and liquidity remain simulation checks.

The dominance check compares rows with the same declared role and access conditions. It
flags rows when another has all costs equal or lower and all benefits equal or higher, with
at least one strict improvement. In 4X it compares unit movement and power or district
output. In the other genres it compares service coverage and capacity, hazard mitigation,
item power, physically identical parts, or staff capacity. Use deterministic game replays
to check actual balance and advancement across the full campaign.
