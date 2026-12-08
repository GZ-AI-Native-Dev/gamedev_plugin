---
name: ga-economy-balance
description: Tune prices, resources, rewards, upgrades and difficulty in a Game-Anything game using ledgers, restricted policies and paired replays. Use when one action dominates, a resource stops mattering or a lead becomes irreversible. Not for changing sourced domain rules or verification thresholds.
---

# Economy and balance

Start with a choice from the playable loop. Name what the player gives up today, when the payoff arrives,
and the world condition that would make the other option better. Use this skill at greybox and again when
content adds a source, a sink, or a new way to win. The [economy role](../ga-roles/roles/economy-balance.md)
hands tuning data and paired traces to systems design and environment engineering.

## 1. Make a ledger from actual transitions

Keep the ledger with the game's design and put shipped constants in the shared rules or their compiled
data. For each scarce resource, name the unit, the turn or clock interval, the initial amount, every
source and sink, and the timing and cap on each. A transfer should debit one owner and credit the other
by the same amount unless the rules specify a fee or loss.

| Beat | Resource and unit | Start | In | Out | Cap loss | End | Choice limited |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Cold morning | Clay, kg | 12 | 8 | 9 | 1 | 10 | Fill a large mould now or reserve clay for repairs |

For each logged turn, reconcile `end = start + in − out − cap loss`. Record minimum, median and maximum
balances at early, middle and late checkpoints. Count how often an option is unaffordable, how often
the player reaches the cap, and whether the player can recover after one plausible mistake. Check zero,
exact purchase cost, one below it and one above the cap. For interacting resources, trace the production
and sale cycle until it closes. A free cycle with a net surplus deserves an explicit rule and a playtest.

Separate domain constants and rule boundaries from authored knobs such as starting stock, demand mix and
opportunity frequency. Look up a deciding rule with [domain sourcing](../ga-domain/SKILL.md) before
changing any transition that uses it.

## 2. Find where a choice disappears

Compare options on the same reachable state. For a delayed payoff, show the turn it arrives and the
chance the run will reach that turn. For a random payoff, log its downside and the count of runs it
decides. For counter-based balance, write a small strategy × situation table and play one reachable
case in which each intended strategy has an advantage. Name the cue that lets a player spot each case.

| Symptom from a replay | Probe | First knob to inspect |
| --- | --- | --- |
| One move is taken in every market | Run a policy that picks it whenever legal | The scenario mix or an omitted opportunity cost |
| A lead determines the match halfway through | Replay one forgone investment from the same early state | Time between reinvestment and payoff |
| The player cannot recover from one mistake | Use the same route with one ordinary early error | A recovery opportunity that still costs time or resources |
| An upgrade is always skipped | Compare its payback turn with the remaining playable horizon | Earliest availability, cost or payoff timing |

## 3. Run a paired tuning pass

1. Save a before build and pick one authored knob. Write a prediction with a measurable result and a
   possible downside. Try the change on 12–20 fixed train seeds first, including failed runs.
2. Use random, informed and one restricted policy relevant to the problem. For a stockpiling exploit,
   always buy storage when legal. For a suspected dead option, remove it from the informed policy's
   choices and inspect the cases where the unrestricted policy used it. Keep seed, tier, scenario and
   policy conditions paired. Keep the public observations and legal moves contract.
3. Open traces at the first divergence. Log outcome, resource trajectories, turns to payoff, choice
   frequency and when a loss became effectively irreversible. Try 64 or more fresh held-out seeds for
   the selected revision if practical. Report the paired difference with seed count and uncertainty,
   and preserve losses with their causes. Keep held-out evaluation out of tuning. Use rotated seats for
   competitive play and look at opening bias as well as overall win rates.
4. Watch a player face the choice once. Ask why they chose it after the outcome. A sound numerical
   trade-off still fails its purpose when the trade-off is invisible at the point of decision.

## Checks

```sh
ga playtest "$game" --only outcome,difficulty,dominance --json
ga arena "$game" --split heldout --n 64 --policies informed,random
ga window "$game" --n 64
```

Set `game` to the package directory. Repeat the arena run for the relevant declared tiers and scenarios.
The playtest suites probe outcomes, difficulty and repeated-action dominance. The arena reports policy
outcomes and the window reports tested tiers against the harness band. Read [the level balance reference](../ga-level-design/references/balance-and-economy.md)
for design diagnostics and use current CLI results for gate verdicts. Keep the ledger, paired traces and
player observation alongside the tuning delta. Sample counts here are starting points for investigation.
