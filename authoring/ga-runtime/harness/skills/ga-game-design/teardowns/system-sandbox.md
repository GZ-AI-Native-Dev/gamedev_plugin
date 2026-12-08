# Systems simulation sandbox

## Composable parts and open solutions

- Give a glassworker a small set of arms and instructions to grip, turn and move parts. In seconds, place or program one operation. In minutes, run or single-step it, identify a collision and change the layout. Once one complete delivery passes, compare working machines by footprint, cycle time and part cost independently. Export a short animation after a solve.
- Teach assembly, one programmed action and one delivery. Keep arms, workpieces and the result in the shot. Show metrics alongside the workstation so the player can compare a cheaper machine with a faster one. Keep components composable and expect players to find combinations the team did not plan.

Reference: Opus Magnum’s independent solution metrics.

## Build, operate and diagnose the same craft

- Snap together a test vehicle on a model airfield, then launch it and fly it. Part placement, attitude changes and staging must change the instruments and flight state immediately. Let a failure leave a specific state to diagnose before a retry. Extend sessions from a first launch to an orbit, a remote landing or maintaining infrastructure.
- Make every added part change the vehicle's constraints. Offer all parts for immediate sandbox testing. A progression path can gate parts through research and a career path can add budgets and upgrades. Always let a player build and run the first working craft.
- Show the vehicle, crew and movement up close and switch to a map for the trajectory. Test which questions each view answers. Start with a small modular prototype, gather feedback and replay the same model after changes to confirm flight remains derived from the craft and its conditions.

Reference: Kerbal Space Program’s connection between assembly and flight telemetry.

## Construction whose failure stays in view

- Build a fruit-lifting contraption from a handful of blocks. Snap in one joint and run it immediately in the same simulation. Follow the contact point, let a part deform or detach visibly, change one block and replay. Progress across scenarios with different terrain or keep iterating in a sandbox with shared blueprints.
- Charge for complexity, size or stability through the scenario constraints. Keep enough empty space around the machine to see its outline and failure point. Let the first direct test teach how the chosen part changes behavior.
- Keep old machines in the regression set when changing the simulation. For a major change such as water behavior, compare old blueprints in the same cases and record which results can be reproduced.

Reference: Besiege’s visible structural failure.

## Our rules

1. `first-output` Run the first device with a few parts and show its output. Remove one connection and repeat the test to show cause and effect.
2. `build-then-use` Make edit and run modes explicit for the same device and allow pause for inspection. If players can edit during live operation, let them save and restore test conditions for comparison.
3. `same-shot-same-result` Run the same initial state and inputs twice and check that the result repeats. For genuine randomness, fix seeds and show the distribution over multiple trials.
4. `undo-and-reset` Undo a modification exactly and start retests from the same state. If irreversibility is part of a contract, offer a full retry that returns to the beginning.
5. `probe-at-source` Inject a controlled fault and see if players can trace it through the device to its cause. Match probes, units and sample timing to the part under test.
6. `open-solutions` Complete the same contract with two designs. Replay and compare size, energy, time or cost. Judge the pass condition by output and let players compare working designs.
7. `stress-window` Require the contract to cover a visible range of loads or states. Check that a baseline design and an oversimplified design diverge within that range.
8. `parts-grammar` Give the same connection or constraint the same meaning across combinations. Check combinations and invalid connections before adding parts.
9. `stage-the-test` Frame key parts and output together at startup, success and failure. Tie small cues and sounds to contacts and readings.
10. `blueprint-progression` Save a device as the starting point for the next job. Use new loads or space limits to force changes, and keep reproducible conditions or versions for existing blueprints.
11. `prototype-the-fault` Greybox one working device and one with a break. Ask a newcomer to locate the break. Fix misleading rules or feedback before adding content.
12. `domain-loop` State the model's approximations and when they apply. On a low-voltage virtual workbench, disconnect one parallel branch, check each branch's output against the source model and score each branch by its actual state.
13. `shared-replay` Hold out whole sets of loads and faults. Give people and agents only measured quantities and use the same rules to replay sustained output and time beyond limits.

## How domain rules enter the loop

A repair technician checks the equipment requirements → connects, measures and replaces parts → runs the specified load on the bench → watches output and traces faults as they propagate → saves the working design and takes the next order. An ideal regulated supply and a limited-capacity supply have different implications when an independent parallel branch opens. The model determines the device response and the contract reads the result. Players can collect blueprints and operating conditions that pass. [Modeling series and parallel circuits](https://openstax.org/books/university-physics-volume-2/pages/10-2-resistors-in-series-and-parallel)

The environment trains causal diagnosis and iterative design. Move from obvious breaks to multiple faults or changing loads, and hold out topologies and operating conditions. Observations leave out unmeasured values. Verify sustained output, limit violations and resource use.
