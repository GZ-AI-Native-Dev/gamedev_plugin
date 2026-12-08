# Narrative game

Drive branches with things the player commits to in the world. Stage the acknowledgment of an
earlier act through changes in a recurring character, object, place or available route.

In `design/branches.md`, **Branch conditions** lists tracked events and route predicates.
**Consequences in the scene** gives the state and staging when routes rejoin or diverge.
**Route replays** gives a reproducible path per ending and for a remembered-variable case.
“Choices have consequences” without a state transition is too thin.

In `design/branch-graph.json`, put the entry scene first, list next IDs, conditions
and effects, and mark at least two routes' endings as terminal. Check every node is reachable
and can reach an ending. Play at least one pair of histories that reach the same scene with
different prior commitments, and verify a visibly different consequence.
