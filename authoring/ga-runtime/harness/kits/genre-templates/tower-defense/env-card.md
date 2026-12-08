# Tower defense

Train finite-throughput coverage and budgeted upgrades across a nine-wave shift.

- `place-<site>-<kind>` spends parts to fit one of two roles at an empty site.
- `upgrade-<site>` extends range and shortens the cycle of an installed station.
- `launch` commits the current wave. `next` closes its report and opens the next one. Both are idle in the sense that they commit without adding equipment.
- The observation contains funds, wave number, catches, leaks, catch threshold, current timed arrivals, the installed stations and route coverage bitmasks. Bit 0 is the first track step. The array is indexed by site, role, upgrade level and lane. Future waves and generation state stay private.
- The wave reward is the difference between its catch and leak fractions. A completed shift adds +1 for meeting the quota or −1 for falling short. Installation gives zero immediate reward. The verifier scores total catches and reports catch, leak and wave counts.
- Difficulty changes the catch quota and starting parts. Three route geometries and seeded load orders produce alternate plans. Train seeds are 100000–199999. Held-out seeds are 400000–499999. Showcase seeds are 700000–709999. Split membership does not alter the transition function.
- The informed policy simulates the visible load and chooses the largest gain in catches per part. It commits when no purchase improves the current wave. The random baseline samples legal actions.

Run `node build-rules.mjs --check` inside the package. From the harness root run `node harness/cli/ga.mjs arena <package> --n 8` or use `node harness/cli/ga.mjs env <package>` for the protocol.
