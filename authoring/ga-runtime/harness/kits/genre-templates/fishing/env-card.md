# Fishing survey environment

Read the water, set a rig, time the hook and work the drag. The visible observation
describes the current spot, bait, depth, light, wind, bite state, pull, line load,
line rating, distance and catch log. The layout in game/data/rules.json describes
the two sites. Encounter cards, fish size before landing and later pulls are private.

Use `node harness/cli/ga.mjs env <package>` for JSONL observation, action, snapshot and
restore requests. The same rules file drives the browser. Every active state has
one idle action, `wait`. Ready actions cast, move, change bait or change depth.
The float state offers wait, guide, set and retrieve where applicable. A hooked fish offers reel, give
line or hold. Every command advances the trip; moving costs two beats.

Each qualified record rewards 0.2. The terminal step also rewards 1 for completing
the survey or −1 for falling short. The
verifier reports qualified records and checks the target at the end of the trip.
Either species can satisfy at most target minus one records. A run with only
one species therefore cannot pass. Catch totals are independent of this cap.

Difficulty 0 supplies preset loaner rigs, a longer bite and a higher-ratio reel.
Difficulties 1 and 2 require players to set their own rigs, raise the record quota
and progressively narrow the line rating.
Train seeds span 100000–199999 and held-out seeds 400000–499999. Showcase seeds
span 700000–709999. The default arena samples matching held-out seeds for the
rig-and-tension baseline and the uniform legal-action baseline.

```sh
node harness/cli/ga.mjs arena <package> --n 8
node harness/cli/ga.mjs arena <package> --split heldout --difficulty 2 --n 8
node <package>/build-rules.mjs --check
```

The shipped policy starts with the ready cricket rig, waits through a twitch,
sets on the dive, yields on the run, and reels during low load. It switches
habitats before the log would be filled with only one species. It never sees
the draw pile or future weather.
