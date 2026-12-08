# Serial dispatch auto-battler

Draft and assign an autonomous crew under contested station capacity, a fixed budget and a shrinking deadline. A training episode is 48 decisions across six heats. The scored return combines heat outcomes and the terminal shift result. Strategies can differ according to whether the limiting post needs a specialist or relief is enough.

The observation exposes current job demands, bay sizes, time limit, rival formation and start delay, draft market, unused credits, placement state and previous heat signs. The future schedule and RNG remain private. The verifier measures shipped units and heat wins from completed transitions. Exact ties award neither crew a heat win.

`ga arena <package> --n 8` compares the declared public-information search and random on matched held-out tasks. The policy evaluates the affordable formations using the same pure simulation. Training seeds are 100000–199999 and held-out seeds are 400000–499999. Use the declared difficulty tiers 0–2.
