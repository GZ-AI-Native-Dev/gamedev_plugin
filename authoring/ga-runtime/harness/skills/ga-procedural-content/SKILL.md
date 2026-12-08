---
name: ga-procedural-content
description: Generate solvable, replayable maps, encounters, or cases for Game-Anything from a seed. Use when variation needs constraints, deterministic retry, seed sampling and inspection of bad rolls. Not for hand-authoring individual levels or adding decorative randomness.
---

# Procedural content

Start from one authored level, route or case that already plays well. Identify the decision that should
survive across seeds and two variables that may change it. In a canal routing game every map offers a
short route with a narrow lock and a longer route that fits the largest load. Vary the distance and
traffic where the resulting choice is visible. Use [level design](../ga-level-design/SKILL.md) to pace the
beats and keep a known playable reference case.

## 1. Generate and validate plain data

Give the generator an identity and version and record its input descriptor. With
[`rules.env.task`](../../kits/schemas/game-api.md#headless-environment-required-for-verified-packages-version-1)
use the supplied seeded random source. Run the same generator and authored tables in the shared runtime.
Keep render calls, ambient effects, locale and wall-clock time outside generation. Give IDs and iteration
stable order. Keep split membership out of gameplay and protect hidden specs from observation and UI.
If the package compiles authored JSON into rules, run its data build `--check` when that data changes.

1. Place the required beats and their dependencies. For a spatial level, build the start-to-goal route
   with its locks and resources, then add branches and dress the layout. For a card or case generator,
   select a legal underlying situation first and derive the available evidence and distractors from it.
2. Validate the generated result against the actual moves and costs. Flood-fill checks simple
   connectivity. A one-use key, consumable fuel or irreversible door needs reachability over position
   **and** relevant inventory, budget and flags. In timed play, include the time bound. A search cap
   reached without a solution is unknown. Log it separately and reject that candidate.
3. Start with at most eight deterministic attempts per episode. Use the same sequence from the same
   descriptor after reset. After exhaustion, use a versioned, prevalidated fallback if it fits that
   scenario and difficulty. Record fallback frequency and test the fallback on purpose. When no valid
   fallback exists, report the seed and failure with the reason.
4. Run one solver witness through the **shipped** rules from the generated start to a terminal result.
   Record the action sequence, final verifier outcome and seed. Keep solved routes and witnesses in QA.

| Invariant | Test |
| --- | --- |
| The first intended move is possible | Check spawn clearance and the initial legal mask |
| A gate can open in the right order | Start the search from the actual empty inventory and look for the required key or resource before each gate |
| Each route affects play | Compare travel cost and consequences for both routes from a matched setup using rule transitions |
| A deciding rule changes the result | Replay the same seed and actions with the original and altered rule. Assert the expected outcome difference. |

## 2. Sweep seeds and inspect variation

Try 32 fixed train seeds spanning scenarios and tiers while building. Record descriptor, generator
version, candidate attempts, invariant result, solve length or pressure at a checkpoint, and elapsed
generation time. Before changing the generator version for release, run a broader sweep. For a fast
generator start with 256 fresh descriptors stratified across tiers and scenarios. Report denominators,
invariant failures, timeouts, fallback share and median/95th-percentile cost. Under independent,
identically distributed draws, zero failures in 256 gives a one-sided 95% upper bound of about 1.2%.
Report stratified sweeps by stratum. Keep a first failure, slowest case, and each fallback as named
regressions.

Check variation on decision-relevant features, such as number of viable routes and difference in
travel time. Distinct art, IDs and rotations can leave the exact same puzzle. Keep a stable showcase
seed for visual review. Play a median case, a pressure extreme and a fallback with normal controls.
Give the reviewer frames from the actual build, including the busiest generated layout.

## Checks

```sh
ga content check "$game"
ga validate "$game" --only env,determinism
ga arena "$game" --split heldout --n 64 --policies informed,random
```

Set `game` to the package directory. Use `content check` for supported authored inputs such as level
plans and content packs. It checks the files and the environment suite samples tasks and replay parity.
Keep the generator's invariant and seed sweep as a package-local check. The arena measures outcomes on
sampled tasks. Use the same scenario and tier for comparisons and rerun on fresh held-out evaluation
seeds after tuning.
