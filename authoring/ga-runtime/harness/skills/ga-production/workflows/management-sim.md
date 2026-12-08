# Management sim

Show a work site where people, stock or services move. Expose the scarce resource at its
point of use, then let a policy decision change who is served, delayed or unable to recover.

In `design/management.md`, **Stock and flow** gives the sources, sinks, caps and schedule.
**Policy comparisons** defines the same-seed baseline and plausible misconception.
**Distress and recovery** describes failure onset and the player's levers to recover.
“Earn money by making good decisions” is too thin.

Extend the shared `design/balance.json` with economic sources, sinks and capacities. Record
`baseline`, `misconception` and `stress` simulated runs in `design/economy-runs.json`.
Keep a reproducible command and measured stock, throughput or wait metric. Compare identical
seeds with distinct policies and replay a pressured run until recovery or failure.

## Content increments

Use the content pack for products, price and demand points, staff roles, wages and shift capacity.
Apply the [JSON Schema](../content/management-sim.schema.json) and reference checks with the
[Node authoring command](../content/README.md) before replaying the milestone.
