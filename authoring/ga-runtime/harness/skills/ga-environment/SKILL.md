---
name: ga-environment
description: Build and evaluate a Game-Anything environment with shared browser and headless rules, tasks, difficulty, seat views, verifiers, and reproducible policy comparisons. Not for rendering or player-facing copy.
---

# Game environments

Start with a job people already enjoy doing. A baker reads an order, works the stations
in sequence and tries to finish before the rush ends. The domain's real rules decide
the consequences. Show them in the room as orders move, time runs down and customers
leave. Name the matching agent capability in `ga.json.env.capabilities`. In this case,
it is sequencing work under a deadline. See [Activity first](../ga-game-design/references/activity-first.md).

## Ship one set of rules

Every game runs in the browser and headlessly. Both use the same deterministic
`game/ga-kernel.js` and `game/rules.js`. Keep rules separate from rendering, wall time
and input bindings. When rules come from data, use the package build to embed the
validated data in `rules.js` and provide a read-only `--check`.

Use the [Game API](../../kits/schemas/game-api.md#headless-environment-required-for-verified-packages-version-1)
for the exact version 1 fields and signatures.

- Declare the observation space, action IDs and parameters, seat mode and IDs,
  tasks and capability in `ga.json.env`. Declare the reference policy in `baselines.informed`.
- `rules.env.observe(S, seat)` returns what that seat can see now. Its legal mask
  tells it what it can do. Keep future events, RNG, seed, task answers and other
  seats' private information with the host. `counterfactual(S)` varies hidden
  information while leaving the observation, active seats and legal moves the same.
  Test a deliberately leaking variant and check histories for hidden clues.
- Use `seats`, `active` and `legal` when the defaults do not fit. For simultaneous
  play, `apply(S, moves, tools)` resolves all seats' moves from the same starting state.
  In turn-based play the ordinary rule transition can handle a validated move.
- `task({seed, split, difficulty, scenario}, random)` generates the case and `setup(S, task)`
  applies it to fresh state. Keep the outcome consistent when the same case is replayed.
- `verify(S, seat, task)` gives the terminal `success`, `outcome`, finite `score` and
  optional metrics. A reward can mark progress toward that outcome. Reconcile the
  rewards against the score and test whether waiting, repeating or reversing a move
  can earn points without progress.

## Give players and agents room to improve

Give the easiest task a complete short job. Raise difficulty by tightening a useful
constraint or adding a decision that changes the result. Use at least three difficulty
levels with different starting conditions. Longer tasks should reward planning, recovery
and decisions whose consequences carry into later turns.

Keep seed ranges disjoint. Train on `train`. Use `validation` where declared, or a
separate fold of `train`, to select revisions. Reserve `heldout` for final evaluation.
Use `showcase` for public replays and examples. Keep private task specs, snapshots and
raw traces with the evaluator.

Start with legal random and a reference policy that uses visible domain signals. In a
rival game, swap seats on the same seed and keep the opponent fixed when comparing
revisions. In solo play, compare policies on the same tasks. Measure the difficulty
curve and serve fresh cases where the tested policy succeeds around 20–80% of the time.
If no tested level fits, record that. `npx ga window` probes the window. `npx ga evolve`
compares revisions on a separate selection fold before promotion.

For a rival or teammate driven by an agent, pass only `{observation, legal}` and its
own bounded memory. Validate moves through the shared rules. Set a decision deadline
and use a legal fallback when it expires. Stage consequences at the object they come
from, such as the oven or the till. Test that late or invalid input cannot take an
extra turn. See the [seat driver](kit/README.md).

## Show the evidence

Run the package's data build check when it has one, then run
`npx ga validate <package> --only env`. Inspect terminal verifier results,
headless/browser parity, leaks and `details.window`. Check rule changes with the
existing ablation diagnostic and investigate any shortcut that can beat the intended
job. See [Capability examples](references/capabilities.md).

Record the capability, difficulty, splits, verifier and simulation limits in the
[environment card](templates/env-card.md). To show a reader a reproducible result, run
`node harness/cli/lib/runcard.mjs` from the source checkout. It runs two policies on public
seeds and writes a comparison in JSON and a bilingual page. [Run card guide](../../agent-api/docs/RUN_CARD.md).
Show a browser replay alongside the card. Record legal actions, reward, verifier, and the
commands and seeds for the random and informed baselines. Sandbox acceptance uses reproducible
tasks and outcomes. Policy improvement over successive checkpoints is an optional diagnostic.

For an authorized handoff to a competition runner, package the frozen build and policy adapter, measured
budgets, and public replay. Keep raw traces on the evaluator and follow the
[Local runner protocol and clients](../../kits/schemas/game-api.md#local-protocol-and-clients).
