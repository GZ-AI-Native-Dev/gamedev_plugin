# Breeding sim environment

Plan pairs from the visible traits, lineage labels and test results. Fill each order before its deadline while keeping enough space for the next batch. The authored domain uses fictional objects and a three-marker inheritance model.

- `pick-0` through `pick-9` select an occupied slot. `cross-0` through `cross-9` pair a selected parent with another and advance one week. `self` copies a single parent and also advances one week.
- `deliver`, `compost` and `drop` deliver, clear and deselect the chosen slot. `wait` is the sole idle action. Most bench chores leave the week unchanged. A week also advances when the chore budget runs out.
- The observation preserves the launch game's field names. `colour`, `frilly` and `dwarf` mean the active theme's first, second and third visible traits. The public label bit masks encode possible dominant counts (0, 1, 2). Known phase and test counts are visible on the bench. Genomes with ambiguous labels, the next stock and RNG stay private.
- The ordinary season adds the four orders in sequence. Difficulty 1 through 4 runs the first one through four orders. `shuffled` is the ablation scenario, with independent random offspring and no inherited phase inference. It preserves the delivery goals.
- Each completed order yields +0.25, the last yields +1, a strike yields −0.1 and a loss yields −1. Other steps yield 0. The terminal verifier checks completion with no terminal failure and scores `filled − 0.25 × strikes`. A repeat-line order checks the visible phenotype and a batch of copies.
- Train seeds are 100000–199999 and held-out seeds are 400000–499999, inclusive. Seed the env independently of the policy. The informed baseline reads only the public view and the declared batch size and proof count. Random samples the current legal action mask.

```sh
node harness/cli/ga.mjs env harness/kits/genre-templates/breeding-sim
node harness/cli/ga.mjs arena harness/kits/genre-templates/breeding-sim --split heldout --n 8
```
