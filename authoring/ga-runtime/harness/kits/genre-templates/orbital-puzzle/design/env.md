The carrier has to time and size burns, phase onto a moving receiver and leave enough fuel to dock. The authored field and contracts are in `game/data/rules.json`.

`reset(seed)` starts the campaign. `ga env` also accepts generated tasks with difficulties 1–4. They progress from a close pass to an outward transfer, an added same-ring pursuit and finally an inward return under tighter margins.

Policy input includes the current clock and deadline, position and velocity, fuel and cargo, current receiver radius and bearing, delivery totals and whether retro is unlocked. It leaves future contracts and the RNG private. The declared actions are `coast`, `warp`, `dock` and six `burn-{pro,retro}-{200,50,10}` actions. Use the live legal mask.

A non-final delivery pays +0.25, other non-terminal moves pay 0, the final delivery pays +1 and failure pays −1. The terminal verifier reports success and outcome independently of rewards. It scores 1,000 per delivery with a fuel-saved bonus on victory, and returns delivered count, fuel saved, total Δv and elapsed minutes. Informed reads the public episode and the published field constants. The arena's random policy samples legal moves.

Train seeds 100000–199999, held-out seeds 400000–499999 and showcase seeds 700000–709999 are disjoint. Replay using the same seed, difficulty, split and action sequence.

```sh
node harness/cli/ga.mjs env harness/kits/genre-templates/orbital-puzzle
node harness/cli/ga.mjs arena harness/kits/genre-templates/orbital-puzzle --split heldout --n 8
```
