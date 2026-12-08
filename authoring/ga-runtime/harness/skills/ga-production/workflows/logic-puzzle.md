# Discrete logic puzzle

Author one small board on which a player can see why a legal move changes the result. At a
number-switch station, changing one connection can exhaust a shared capacity and stop a second
route. Put the affected route and its reading on the board. Make the browser and headless runner
use the same deterministic resolver and let undo restore the whole state, including the RNG.

## Put the completion contract in the package

In `design/puzzle.md`, give the update order, completion predicate, difficulty metric and exact
state that undo restores. Say when two routes count as the same answer. A puzzle can admit several
valid constructions or require exactly one under the stated equivalence.

## Reproduce each beat

Run `node design/solver.mjs` with the documented options and write `design/puzzle-checks.json`.
Include every playable beat, its minimum moves, explored states and number of distinct solutions.
Reject a board with no solution and reject a second solution for a uniqueness-required board.
The production suite reads the generated records. Save the command output and a browser trace
that makes a move, undoes it and makes it again. Compare the restored state and the two results.
