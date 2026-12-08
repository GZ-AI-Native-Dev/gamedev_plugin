# Card Duel

Install parts from a private deck to match a shared target. Each bench spends work, locks its reading, and earns points for precision. A parallel connection goes around the entire rig as it stands, so adding a part and then putting a branch around it can hit a reading that neither card can reach alone.

| Theme | Domain | Style pack |
| --- | --- | --- |
| `default` — Bench Current | Equivalent resistance of a resistor network | Flat Vector |
| `heatline` — Heatline | Steady-state thermal resistance of wall specimens | Ink & Paper |
| `spring-fair` — Spring Fair | Compliance of ideal spring rigs | Bold Comic |

## Play and build

Run these commands from the repository root.

```sh
node harness/cli/ga.mjs serve harness/kits/genre-templates/card-duel
node harness/kits/genre-templates/card-duel/materialize.mjs heatline .ga-tmp/my-heatline
node harness/cli/ga.mjs serve .ga-tmp/my-heatline
```

Click a card or press 1–4. Choose **Lock reading** to judge the heat. Unused cards carry over and both benches recover all work for the next heat. Escape pauses. Retry restores the original deal. Set `?lang=en` or `?lang=zh-CN` to choose a language and `?seed=17` to replay a seed.

## Make a variant

Copy `theme.json` to `themes/<slug>/theme.json` and `rules/default.json` to `rules/<slug>.json`. The theme provides a physical domain, its source and bilingual board copy. The rules provide the part values, work costs, supplies, tolerance bands and heats. Keep the same four slot IDs and lock action. Start with a three-card hand whose first two cards overshoot and restore the first target.

Build a fresh default under workspace scratch with `node harness/kits/genre-templates/card-duel/materialize.mjs --sync-default`. Use `--check` to validate all themes. An exported package is self-contained. It recompiles its embedded rules with `node build-rules.mjs`.

```sh
node --test harness/kits/genre-templates/card-duel/test/rules.test.mjs
node harness/cli/ga.mjs arena .ga-tmp/my-heatline --n 8
```

See the environment card (`env-card.md` in the built package) for the two-seat API, capability, reward and seed ranges. [Tournament rules](design/trials-v1.md) specify scoring and ties.
