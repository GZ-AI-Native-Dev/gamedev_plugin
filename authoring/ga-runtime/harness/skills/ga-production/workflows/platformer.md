# Platformer

Make one room express the movement fantasy. Use fixed physics ticks and size the critical route
from measured movement, with margin before optional maximum-reach jumps.

In `design/platformer.md`, **Movement contract** includes control mapping, releases, tick
rate and actual movement constants. **Teaching geometry** connects the safe first jump,
pressure and combinations. **Measured reach** records a seeded input sequence and collision
that decides whether the route fits. “Good jumps, more pitfalls” is too thin.

Use `design/jump-tuning.json` to record buffer, coyote window, apex, measured reach and
required gap. Exercise tap and hold, inputs just inside and outside the grace window,
a ceiling collision and a quick retry. Keep the geometry and spawn/exit data for each stage.
