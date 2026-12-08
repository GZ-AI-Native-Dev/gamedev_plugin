# Corner Market

From a workspace where `game-anything` is installed:

```sh
root=$(npx ga where)
market="$root/harness/agent-api/examples/market"
npx ga serve "$market"
```

Take a delivery from the cart, adjust the price on the shelves, then open the till.
Run the store for 14 days. A crate that misses two trading days spoils. A shop that cannot cover its rent closes early. The cash
total includes every delivery, every sale and the daily rent. Watch the champion
from the storefront or challenge the same bot on a matching showcase scenario.

The capability is perishable inventory allocation under uncertain demand. The
example includes a solo evaluation and an optional rival store on a shared market.
The player sees the weekday, weather, forecast cues, their stock and till. The
policy's observation adds exact quantities the shopkeeper could count. The
verifier scores final cash against the solo target or the rival's cash. This model
simplifies assortment, delivery scheduling and price elasticity to focus on
purchasing and pricing over repeated trading days.

Run the [environment commands](../../../kits/schemas/game-api.md#policy-evaluation)
for the baselines, rival league and curriculum. The public browser ladder uses the
`showcase` seeds. To regenerate it into a fresh file, run:

```sh
npx ga arena "$market" \
  --split showcase --n 3 --ladder .ga-tmp/market-ladder.json
```

Train and evaluate a tabular policy using the bundled Python client:

```sh
PYTHONPATH="$root/harness/agent-api/python" python3 -B "$market/train_market.py"
```
