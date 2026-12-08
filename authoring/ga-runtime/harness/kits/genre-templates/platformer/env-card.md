# Platformer environment

The task trains momentum planning under a deadline. Read the current ledges, plan the run-up, cross, and reach the pickup dock in five rooms. Grounded running accelerates. Coasting decelerates on the current deck. A jump carries its horizontal velocity without air control. Falls return to the current checkpoint and keep collected items.

- `run`, `jump` and `wait` advance four fixed physics ticks. `wait` is the single idle action, shown as Coast. A jump press is buffered for two ticks and may be accepted within two ticks of leaving an edge.
- The public observation contains current geometry, time left, position, velocity, contact, input grace, and motion constants. Later room layouts and the generator state are private. Seeded tasks vary the current and future rooms once their respective checkpoints become visible.
- Gain 0.2 per pickup, lose 0.07 per fall, gain 1 for delivery and lose 1 when the room’s move budget ends the run. The verifier checks five ordered pickups on their actual destination surfaces and within their dock spans.
- Lower tiers extend runways, widen and lower landing decks, and allow more commands per room. Train seeds 100000–199999, held-out 400000–499999, showcase 700000–709999. Splits select the sampling range and use the same rule generator.
- Legal-random samples the mask. `agents/informed.mjs` projects the current ballistic landing using only the public observation. It has no seed, future sections or route solutions.

Run `node harness/cli/ga.mjs env <package>` or `node harness/cli/ga.mjs arena <package> --n 8` from the repository. Serve the package and use `?seed=1&lang=en` or `?seed=1&lang=zh-CN`.
