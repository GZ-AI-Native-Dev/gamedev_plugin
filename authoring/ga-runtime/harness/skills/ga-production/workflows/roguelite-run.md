# Roguelite

Build a repeatable run through a world. Give two credible build directions, a route fork
with a real trade-off, an outcome, and the next run's opening. Show where a build changes
how the next room plays.

In `design/run.md`, **Run and reset** defines the sequence and inventory reset.
**Generation and fairness** names generation constraints, dead ends and seeded replay.
**Carryover and run variety** maps permanent unlocks, their scope and varied strategies.
“Procedural rooms and permanent upgrades” is too thin.

Capture distinct seeds and both terminal outcomes in `design/seed-sweep.json`. Replay a seed
with different build choices and verify that generation does not change under the same seed
and inputs. Author `game/data/rooms.json` and `game/data/loot.json` with room layout files,
threat tiers, weighted rewards and existing effect IDs. Test a route with a scarce reward and
one with a capped modifier. Land new rooms and rewards as data and retest old seeds for pool
compatibility.
