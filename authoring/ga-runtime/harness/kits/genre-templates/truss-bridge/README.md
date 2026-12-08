# Truss Bridge

Add braces to a pin-jointed span, pick stock to handle push and pull, and roll a loaded
cart across. A tie that works at one joint can go slack when moved beside a pier. The
test reveals the signed forces and stops at the first failed member.

| Theme | Setting | Style pack |
| --- | --- | --- |
| `default` · Kiln Crossing / 窑场过桥 | Ceramic rods and clay carts cross firing trenches | Flat Vector |
| `glasshouse` · Glasshouse Relay / 温室接力 | Trays and water carts traverse greenhouse aisles | Bold Comic |
| `relay` · Last Relay / 末班中继 | Battery sleds cross shafts at a night relay yard | Monochrome Dither |

## Play and build

Run from the Game-Anything root.

```sh
node harness/cli/ga.mjs serve harness/kits/genre-templates/truss-bridge
node harness/kits/genre-templates/truss-bridge/materialize.mjs glasshouse .ga-tmp/my-glasshouse
node harness/cli/ga.mjs serve .ga-tmp/my-glasshouse
```

Use `?lang=en` or `?lang=zh-CN` for the opening language, `?seed=17` to replay a
campaign, and `?fast=1` to skip the test-drive animation. Tap the circular joint-to-joint
targets to fit or recover stock. Select a different stock on the tray to replace a member.
Tab and Enter operate the same controls. Each change uses one move. Sending the cart
early saves daylight. At zero moves it rolls on its own.

## Make another version

Pair `themes/<slug>/theme.json` with `rules/<slug>.json`. The root `theme.json`
and `rules/default.json` are the shipped default.

| Input | Knobs |
| --- | --- |
| Theme JSON | Package ID, setting slug, world description and 2D pack. Pick `kiln`, `canopy` or `relay` for the banks and `pots`, `seedlings` or `cells` for the cart. Set highlight, roof, load and heat swatches. |
| Theme locale tables | Provide matched English and Simplified Chinese titles, goals, opening prompts, material names, site names and vehicle names. Each site and vehicle ID comes from the paired rule table. |
| Rules JSON | Bay length, deck weight, test interval and reserve for reference sizing. Preserve the material IDs `timber`, `steel`, `cable` while changing their cost, tension and crush limits, EA and EI. The cable ID always represents tension-only stock. |
| Rules JSON | Each vehicle has a gross weight, axle spacing and two shares. Each site defines a span of 2–6 bays, height, optional interior pier, unlocked stock, budget margin, practice attempts and locked member kinds. |
| Rules JSON | Four difficulty tiers select sites, prebuilt share, budget and load multipliers and number of test carts. Set the campaign pressure checkpoints to match the length of a run. The browser opening uses the selected tier, a two-bay practice span with the deck fitted, and prompts its two open end braces. |

`materialize.mjs` validates the pair and writes a self-contained package. Its rule
source and inputs are under `game/data/`. Run `node build-rules.mjs` inside that
package after a rule-only change. To refresh the tracked default from the family
inputs, run the family materializer with `--sync-default`.

```sh
node harness/kits/genre-templates/truss-bridge/materialize.mjs --check
node --test harness/kits/genre-templates/truss-bridge/template.test.mjs
node harness/cli/ga.mjs arena .ga-tmp/my-glasshouse --split heldout --n 8
```

See the environment card (`env-card.md` in the built package) for the observation, rewards, fixed action
space, verifier and split bounds. The reference sizing search evaluates configurations
of alternating braces within the authored topology. The budget comes from a passing
candidate with a margin. The model uses fictional stock data and quasi-static sampling.
