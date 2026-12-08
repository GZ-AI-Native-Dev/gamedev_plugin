# Balance and economy

Balance is what a systems designer owns: the numbers and flows that decide whether the
interesting choices really are choices. **Account for how the long-run returns depend on
the domain rules and quantify the cost of shortcuts.**

## 1. Internal economy: sources, sinks, converters

Adams and Dormans (*Game Mechanics: Advanced Game Design*, 2012, ch. 4 "Internal Economy",
ch. 5 "Machinations", ch. 9 "Building Economies") model a game's resources as flows between
nodes. The main Machinations node types are **sources** (create resources), **pools** (hold
them), **drains** (remove them for good, the usual "sink"), **converters** (turn one resource
into another), **traders** (move resources between owners) and **gates** (redistribute flow by
probability or condition). The feedback structures these diagrams expose largely determine how
the game behaves over time.

Do this for every game with a resource:

1. List every resource the player can see (money, cash, confidence, time, health, actions per
   turn, cards).
2. For each one, list its sources, sinks and converters, with the rate per turn or day at the
   start, middle and end of the game. Put the table in `design.md`.
3. Mark the feedback loops:
   - **positive** (more → more): compounding, snowballing. It creates excitement and decides
     games early. Brake it (caps, rising costs, diminishing returns) or the lame-duck phase
     appears.
   - **negative** (more → less): catch-up and stability. Too much, and good play stops
     mattering (rubber-banding).
4. Tie each knowledge rule to a flow. The misconception should be a policy that *looks* like a
   source but is a drain over time (high deposit rates bring cash in but drain capital every
   night), or a source that *looks* safe but has a delayed drain (risky loans).
5. Check the steady state: with informed play, does each resource stay in a range where
   decisions still matter? A resource that only grows stops being a constraint by mid-game and
   the game goes slack. A resource that only shrinks makes the end feel like a death march.

Hunicke and Chapman's Hamlet (2004) frames difficulty itself as supply and demand of inventory
(health, ammunition). Tuning supply against demand is the economy designer's main difficulty
lever, and it is visible to the player as abundance or scarcity.

## 2. Cost curves

In transitive systems, where some options are simply stronger, balance comes from cost: stronger
options cost more. Schreiber and Romero’s *Game Balance* (CRC Press, 2021, chapter
“Transitive Mechanics and Cost Curves”) describes the method. Express every option’s benefits and
costs in one currency, fit the curve that maps benefit to cost, and look for options above it
(undercosted, overpowered) or below it (overcosted, dead). The curve's shape sets the pacing. A
rising curve rewards saving for later, and a flat or falling one rewards acting early. An option
that offers a choice of benefit X or Y should cost more than X alone or Y alone.

When comparing policies:

- Put the rule-relevant options on the curve with their **true long-run value**, including
  expected losses (EL = PD × LGD in the bank example). The misconception option should sit
  *above* the naive curve, so it looks cheap, and *below* the true curve, so it really costs.
  Trace the gap to the state transition that creates it.
- Every non-misconception option should be on or near the true curve. An option far below it
  is dead content. An option far above it is a dominant strategy.
- For intransitive sets (rock-paper-scissors counters, unit types), check the payoff matrix:
  every option must be the best reply to something the game actually presents.

## 3. Dominant strategies and restricted play

A *dominant strategy* wins regardless of circumstances, so it removes decisions. In a learning
game the worst case is a dominant strategy that ignores the rule, such as always declining
every loan, always holding maximum cash, or spamming one action.

Jaffe et al. (AIIDE 2012, "Evaluating Competitive Game Balance with Restricted Play"; expanded
in Jaffe's 2013 PhD thesis, ch. 4) give the method. To measure how much some dynamic matters,
measure the win rate of an agent that is *restricted* from it, playing against (or, in our
single-player case, compared with) an unrestricted agent of similar skill. Their catalogue of
restrictions maps directly onto checks we can run with `ga` agents:

| Restriction (Jaffe) | Question | Our check |
|---------------------|----------|-----------|
| an action must be used the first *k* times it is available | is that action too strong? | **mono policy**: always pick action type *T* when legal. Win rate must be < 50 % (gate), target < 25 % |
| an action may never be used (or ≤ *k* times) | does that action matter at all? | **ablate an action type**: informed agent forbidden *T*. If its win rate barely drops (< 10 points), *T* is dead or redundant |
| search depth ≤ *k* (random → greedy → deeper) | how much long-term planning is needed? | **skill ladder**: random, depth-1 greedy and informed. Delayed payoffs should leave greedy play below informed play |
| bonus for states near the end | is the outcome known long before the end (lame duck)? | **decided-at**: how early `progress()` predicts the result |
| low-entropy play (few distinct moves) | does unpredictability matter? | mostly for opponents; rarely relevant here |
| treat some win states as losses | are multiple win paths real? | for games with alternative wins |

Our version of restricted play adds one restriction Jaffe did not need: the **misconception
agent** (the `groundTruth` gate), which is restricted to act out a wrong belief whenever it can.
That is restricted play used as a learning measure.

Thresholds and their reasoning are in `levels-json-and-gates.md`. Design guidance:

- If the mono policy for some action type wins often, the action is undercosted or its
  counter-pressure never comes. Add the situation where spamming it fails (the run that
  punishes zero reserves, the customer who needs a loan), rather than nerfing the number.
- If *never use T* barely hurts, either cut *T* or give it a situation where it is the best
  reply.
- If greedy depth-1 play wins nearly as often as informed play, the rule has no delayed
  consequence. Revisit the knowledge → mechanic table.

## 4. Randomness: input, not output

Input randomness gives the player information before a decision, such as a new map, face-up
market or customer queue. Output randomness changes the result after the player commits, such
as a roll to hit. The less time the player has to respond to a random event, the harder it is to
connect the outcome to their decision.

Make it possible to attribute an outcome to the decision and to the risk implied by it. Treat
a single random outcome as one draw from a visible range. Rules:

- Deal randomness before the decision: who walks in, which clue is available, what the weather
  forecast says.
- When an outcome must be probabilistic because the rule is about probability (default risk),
  show the odds before the choice, and judge the player over many draws, not one. Twelve loans
  with a visible default rate teach expected value, and one coin flip teaches nothing.
- Cap the variance of any single draw so that no one roll can end a run that was played well.
  Check it: the informed agent's losses should not cluster on single unlucky events. Read the
  seeds it lost on and see what killed it.
- Never let randomness touch the knowledge rule's verdict. The misconception loses
  deterministically or with high, visible probability, every time.
- All randomness comes from the seeded RNG (the `determinism` gate).

## 5. Balance review numbers (ours)

| Check | Healthy | Smell |
|-------|---------|-------|
| informed win rate | 60–85 % | > 95 %: no tension. < 60 %: fails `outcome` |
| best mono policy | < 25 % | ≥ 50 %: fails the gate |
| misconception agents | ≥ 30 points below informed (`groundTruth` gate) | close to informed: the rule does not decide |
| depth-1 greedy | ≥ 20 points below informed | close to informed: no planning needed |
| ablating any core action type | ≥ 10 points drop | ~0: dead action |
| informed losses caused by a single random event | < 20 % of its losses | high: output randomness decides |
| resource ranges at mid-game | each limiting resource binds in ≥ 1 decision per beat | never binds: slack |
