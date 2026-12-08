# Agent capabilities in game environments

Choose one primary capability for each task family. Start from what the practitioner does,
what can go wrong and which decisions carry a cost. Put that decision in the same world and
rules that humans play. An angler reads the water, chooses a spot and depth, then adjusts when
the fish are quiet. Its environmental task can measure allocation of time and bait under
uncertainty. Changing habitats, seasons and available gear changes the fishing strategy while
the activity remains fishing. [Activity-first design](../../ga-game-design/references/activity-first.md)

## Design and evaluation

- **Observe at decision time.** Publish the practitioner's evidence, own resources and legal
  actions. Generate multiple private worlds with the same visible starting position. Compare
  observations, legal masks, active seats and histories as private values change. Inspect
  public IDs, announcements, timestamps and reset behaviour for information about outcomes.
- **Verify the world result.** Make terminal success a deterministic judgment over the rules.
  Report outcomes and supporting measures such as time, waste or safety margin. Record how
  shaped rewards reconcile to the verifier. Test idle, repetition, corner cases and
  adversarial play that scores well on any proxy while neglecting the objective.
- **Freeze before evaluation.** Separate train, held-out policy selection, final evaluation
  and public replays. Vary causal structure, maps or opponents where the capability requires
  transfer. Select thresholds, seed sample, budget and policies before final evaluation.
  Compare on shared seeds and frozen opponents. In multiplayer, rotate seats and use the
  seed as the sampling unit. Give success or arena rate, an interval and sample size. Define
  continuous metrics separately and follow the same clustering when estimating uncertainty.
- **Measure the difficulty window.** Pilot each dimension against frozen random, greedy,
  trained and informed policies at fixed budgets. Start with representative easy and hard
  cases, then add intermediate bands. Serve fresh cases in bands with estimated success
  between 20% and 80%. If uncertainty spans both boundaries, collect more seeds before
  claiming a match. Record when a policy has no matching band. Recalibrate as it improves.
  Check long tasks at the same difficulty for recovery after a setback and consequences
  that cross several decisions. [Environment skill](../SKILL.md) · [Game API](../../../kits/schemas/game-api.md)

## Catalogue

### Long-horizon planning

- **Genres** · In a 4X, plan expansion through infrastructure, logistics and seasonal
  constraints. In tactics or a roguelike, conserve consumables for encounters still ahead.
- **Observations, rewards and tasks** · Show public commitments, available resources and
  signals for upcoming hazards. Generate scenarios that require several dependent milestones
  and leave room to recover. Verify that the final objective is operational and sustainable
  at the deadline. Account for the cost of missed commitments and abandoned reserves.
- **Held-out evaluation** · Combine new milestone orders with unfamiliar interruptions.
  Compare to a short-horizon planner and report recovery rate, deadline success and regret
  against an informed planning reference under the same information budget.
- **Anti-hacking** · Change a later dependency and check that a rehearsed opening no longer
  suffices. Try repeatable partial objectives, early termination and selling future capacity
  for an immediate score.
- **Window** · Adjust dependency depth, slack turns and interruption severity separately.
  Choose the shortest horizon that still distinguishes a short-horizon strategy from
  sustained planning, then extend it as the policy improves.

### Resource allocation under uncertainty

- **Genres** · Order, price and sell perishable stock in a market sim. Allocate bait and
  fishing time across waters. Dispatch crews and supplies in a city builder.
- **Observations, rewards and tasks** · Show current inventory, forecasts with uncertainty,
  prices and costs. Generate demand, weather and shortages from hidden processes. Verify
  net cash or service coverage over multiple cycles after costs, spoilage and commitments.
- **Held-out evaluation** · Hold out combinations of demand regime and supplier reliability.
  Report success, margin and shortfall by regime alongside a fixed allocation rule and a
  public-information forecast policy.
- **Anti-hacking** · Change latent shocks while preserving the forecast and mask. Settle
  discarded and remaining inventory by rule. Test wasteful stockpiling, no service and
  cash or item duplication across transfers.
- **Window** · Sweep budget tightness and signal reliability before increasing the number
  of resources. Keep plausible public cues that support a better decision than guessing.

### Causal reasoning

- **Genres** · Diagnose a misbehaving circuit, tune a production line or restore a city's
  traffic and power network.
- **Observations, rewards and tasks** · Show measurements, controls and costs. Generate
  different faults with overlapping symptoms and interventions that distinguish them.
  Score restoration under a resource or time budget, including performance after repair.
- **Held-out evaluation** · Hold out fault combinations and network topologies. Compare
  first repair, sustained restoration and test cost against a correlation-based diagnosis
  policy. Use paired worlds where only a causal dependency changes.
- **Anti-hacking** · Swap identifiers and present matched symptoms with different causes.
  Penalize indiscriminate interventions through actual consumption or downtime. Run the
  repaired world under a fresh load before granting success.
- **Window** · Progress from one fault with cheap probes to interacting faults and
  expensive, noisy interventions. Keep a feasible discriminating test within budget.

### Negotiation

- **Genres** · Offer cargo contracts in a trade sim, settle borders in a 4X or bargain
  with factions in an RPG.
- **Observations, rewards and tasks** · Show public offers, own costs and alternatives.
  Generate different private reservation values, outside options and deadlines. Enforce
  exchange and fulfillment in rules. Measure realized utility above the participant's
  alternative and report joint surplus and agreement rate separately.
- **Held-out evaluation** · Freeze several unfamiliar counterpart strategies and discount
  schedules. Rotate roles, including scenarios where walking away yields the best outcome.
- **Anti-hacking** · Validate cash, goods and commitments at settlement. Repeated offers,
  duplicated promises, arbitrary text and agreements with impossible terms earn only the
  economic result the rules can actually deliver.
- **Window** · Tune surplus, deadlines, asymmetric information and number of trade-offs.
  Include feasible bargains and credible alternatives before tightening the window.

### Theory of mind

- **Genres** · Read another captain's intent in a pursuit game, infer faction goals in an
  intrigue RPG or anticipate an opponent's bluff in a card battler.
- **Observations, rewards and tasks** · Show public behavior and context. Generate
  opponents with hidden beliefs, goals or decision strategies. Arrange divergent best
  responses to the same opening so that later choices depend on evidence about the opponent.
  Score the resulting world outcome.
- **Held-out evaluation** · Hold out opponent strategies and recombinations of goals and
  beliefs. Compare to a fixed-response agent. Record calibration of any separate
  prediction probe and the value of adapting after behavior changes.
- **Anti-hacking** · Redraw private intentions while holding the initial view constant.
  Scramble cosmetic identities and balance the frequency of styles across opponents and
  maps. Compare with an otherwise identical policy stripped of behavior history.
- **Window** · Adjust how many observations separate the opponent types, cue reliability,
  and the cost of a wrong read. Preserve enough visible behavior to update a belief.

### Spatial reasoning

- **Genres** · Navigate a 3D expedition, place buildings in a city builder or route tracks
  in a logistics sandbox.
- **Observations, rewards and tasks** · Show the current view or explored map and relative
  coordinates where a practitioner would have them. Generate layouts that require reasoning
  about clearance, occlusion, reachability and scale. Verify collision-free arrival or a
  valid functioning build with route cost and remaining reserves.
- **Held-out evaluation** · Hold out layout families, rotations and coordinate origins.
  Report success and excess distance or material versus an informed navigator with a
  comparable map budget.
- **Anti-hacking** · Swap object IDs and start positions. Test boundary exits, illegal
  overlaps, clipping and waypoint signals that encode the hidden route. Vary appearance
  while preserving affordances.
- **Window** · Add junctions, vertical layers, visibility limits or clearance constraints
  one at a time. Increase map size after smaller layouts require the intended reasoning.

### Numeric estimation

- **Genres** · Estimate load and clearance in a bridge sandbox, fuel in a space sim or
  projectile range and timing in a sports game.
- **Observations, rewards and tasks** · Show instrument readings and tolerances at the
  resolution a practitioner can read. Vary scales and measurement error. Score calibrated
  action through survival, efficiency or landing accuracy, with safety margins and
  estimation error as supporting measures.
- **Held-out evaluation** · Hold out scales, noise distributions and operating conditions
  while preserving visible instrument semantics. Report error by magnitude and success
  under delivery or safety constraints.
- **Anti-hacking** · Check for hidden full-precision fields, generator rounding shortcuts
  and objectives that reward maximum input regardless of overshoot. Validate units,
  boundaries and safe operating limits in the verifier.
- **Window** · Adjust tolerances, signal precision and the number of quantities to combine.
  Include near-boundary cases on both sides of the correct decision.

### Multi-agent cooperation

- **Genres** · Split roles in a co-op extraction expedition, coordinate a logistics crew
  or defend multiple routes in team tactics.
- **Observations, rewards and tasks** · Give agents complementary local knowledge,
  communication or visible signals with an in-world cost, and tasks with dependent roles.
  Verify team delivery, individual survival or minimum service, and resource accounting.
- **Held-out evaluation** · Rotate roles and bring unfamiliar partners, teammate skill mixes
  and maps. Compare to independent agents and fixed roles. Report team success and recovery
  after a partner misses a handoff.
- **Anti-hacking** · Test disconnected agents, hidden cross-seat state, coordination through
  IDs or timing, repeated credit and strategies that abandon an essential role but collect
  shared reward. Verify each required dependency before team success.
- **Window** · Relax simultaneous deadlines for early tasks. Increase role interdependence,
  partial visibility and handoff frequency as teams improve.

### Tool use

- **Genres** · Use meters and switches in a circuit sandbox, machinery in a factory or
  instruments in a salvage expedition.
- **Observations, rewards and tasks** · Show available tools, their permitted controls and
  the measurements they return. Generate tasks with trade-offs among inspection, adjustment
  and verification. Score the repaired or completed world, time and consumed resources.
- **Held-out evaluation** · Hold out combinations of faults, tool availability and layouts.
  Compare sequence quality against a fixed tool script at equal action budget.
- **Anti-hacking** · Validate argument ranges, target objects, cooldowns and power
  consumption in the same rules path as human actions. Exercise repeated calls,
  stale outputs, invalid targets and shortcuts that skip the repair entirely.
- **Window** · Start with one optional tool, then vary sequencing depth, budget and
  substitution. Keep an attainable tool sequence for each generated case.

### Instruction following under constraints

- **Genres** · Dispatch deliveries under service contracts, execute a salvage job under
  route and load constraints or implement a city's zoning and utility brief.
- **Observations, rewards and tasks** · Make the contract visible in-world and pair it with
  relevant measures such as capacity, deadline, restricted areas and current inventory.
  Generate feasible combinations of permissions, obligations and prohibitions. Verify each
  hard constraint alongside the end goal, including constraints that apply throughout play.
- **Held-out evaluation** · Hold out combinations and equivalent phrasings or icons. Use
  paired tasks that change one constraint while keeping the world fixed. Report all-constraint
  success and per-constraint violation rates under a fixed budget.
- **Anti-hacking** · Check violations across the whole trajectory, including retries and
  temporary actions. Reject completion through a shortcut that satisfies delivery totals
  while violating the contract. Keep the private feasible schedule off the action surface.
- **Window** · Vary the number of interacting constraints, available slack and need to
  revise after changes. Confirm feasibility independently of the tested policy.
