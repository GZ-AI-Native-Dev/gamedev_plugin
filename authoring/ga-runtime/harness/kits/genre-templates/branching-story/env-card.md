# Branching story environment

The player prepares a licensed work for a public event. Train planning across
a remembered commitment, a conditional scene, a fixed release deadline and a
controlled publication decision. A correct rights decision alone cannot undo
a missed handoff.

- Actions are open and read in the tutorial, left and right for the docket's current proposals, and wait
  to let the current opportunity pass. The mask can remove the second proposal
  when only one person or document is available. Each move spends one turn.
- Observations contain the current beat, minutes, audience, promise, revealed
  room, selected copy, credit and licence conditions, and handoff state. The
  exact creator scheduling conflict, future travel delay and RNG stay private.
- Train seeds are 100000–199999. Held-out seeds are 400000–499999. Showcase
  seeds are 700000–709999. Three tiers vary available minutes, required audience,
  and whether the staffed house reserve is available.
- The terminal verifier checks the ending and returns actual audience for a
  valid release. The default environment reward is zero until the terminal
  outcome, then +1 for a release or −1 for a blocked or held submission.
- The informed policy reads the current observation and legal actions. The
  random baseline samples the legal mask, including wait.

```sh
node harness/cli/ga.mjs env harness/kits/genre-templates/branching-story
node harness/cli/ga.mjs arena harness/kits/genre-templates/branching-story --n 8
```
