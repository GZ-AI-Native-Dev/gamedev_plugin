# Verify that a rule decides outcomes

A rule test answers whether the simulation implements the cited relationship. The rule-change replay asks whether changing that relationship changes an outcome. The existing internal policy comparison asks whether a player can benefit from acting on the relationship. Keep the three pieces of evidence with check #5, “Real rules decide the outcome.”

## State and outcome

1. Pick a rule ID and the transition that reads it. Fix the starting seed, scenario and actions. Write expected values or invariants from the source or a worked example before running the code.
2. Drive ordinary legal moves through the shared rules via a seeded state check or the [headless API](../../../kits/schemas/game-api.md#local-protocol-and-clients). Assert the deciding value or event and the outcome that reads it. Use a tolerance with stated units when the source value or implementation uses floating-point precision.
3. Include an ordinary case, the first value on either side of a threshold or a source exception where applicable, and the tempting mistake. For a broad relationship, test a property across valid inputs. For a stochastic relationship, compare across a fixed seed set and report the sample and spread.
4. In an isolated copy, change or remove just the target rule. Repeat the same seed and legal moves, then record the original and changed state and result. Keep this variant in test data or scratch space so browser play and agent observations use the unchanged rule.

The [electronics example](../examples/electronics/checks.mjs) checks work orders through `reset`, `step`, `snapshot` and `verify`. K1 references the parallel-resistance formula. Independent fixtures expect results in mA and confirm the bench target is inclusive. With the parallel calculation replaced by the series calculation, the identical 6 V, 60 Ω + 60 Ω job changes from 200 mA / won to 50 mA / lost. The current kernel and environment loader exercise the pattern in `node --test harness/cli/test/domain-ground-truth.test.mjs` from the repo root.

## Internal play comparison

For each deciding row with `kind: "skill"`, expose the legacy action tags `K1:follow` and `K1:violate` on that decision. Tag the move in context and leave neutral moves untagged. The same move can be sound on one job and a mistake on another. Give the informed and misconception policies comparable starts and a real choice between legal moves. Place the rule's effect in the shared simulation and let the policy act on what a player can observe.

Run `node harness/cli/ga.mjs verify <package> --only groundTruth`. Today the `groundTruth` suite measures how often the tagged mistake is offered and chosen, and how the informed and misconception win rates differ. Use its actual thresholds and report the sample. The isolated rule-change replay above supplies the code-level comparison. Where players should carry the decision to a new situation, use another job or layout with the same underlying constraint and new surface cues.

Keep any unresolved conflict, uncovered material exception or failed case in the disposition for check #5.
