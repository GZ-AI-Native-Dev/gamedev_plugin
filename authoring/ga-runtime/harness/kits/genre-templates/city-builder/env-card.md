# City builder environment

The capability is budgeted service planning under runoff and growing demand. A permit can build one road and one zone each season. Carts depend on their depot route. A detention decision on one lot can preserve the other districts' service at the next storm peak.

| Action | Meaning |
| --- | --- |
| `road-low` | Connect the current lot to the cheaper trunk through the flood crossing. |
| `road-ridge` | Connect the current lot to the route above the flood line. |
| `zone-homes` | Zone the connected lot for housing. |
| `zone-basin` | Build stormwater storage after the basin permit opens. |
| `wait` | Advance the season. This is the sole idle action. Waiting with a finished project runs deliveries and collects its grant. |

The browser and headless runner use the same rules and kernel. They observe the eight lots, their visible construction costs and storage, the current lot and forecast, supplied households, cash, the crossing limit and upkeep. The observation omits exact future rainfall, future permit order and PRNG state. The public theme's rain ranges are available to a policy.

The terminal verifier succeeds after eight seasons if enough households received their final deliveries and the cash reserve is covered. Its score is the final number of supplied families. Intermediate reward is the change in supplied families divided by total housing capacity. The terminal step also supplies +1 for success or −1 for loss.

Train seeds are 100000–199999. Held-out seeds are 400000–499999. Showcase seeds are 700000–709999. The three difficulties change starting cash, the cash reserve, crossing tolerance and handover target.

Run `node harness/cli/ga.mjs env <package>` for the JSON Lines interface. Run `node harness/cli/ga.mjs arena <package> --n 8` for a fixed eight-task comparison. Legal random samples from the available actions. The included informed policy projects 24 candidate plans against the top of the published rain range, uses surveyed terrain and assumes a release order for the remaining lots. It uses the same settlement function as the game.
