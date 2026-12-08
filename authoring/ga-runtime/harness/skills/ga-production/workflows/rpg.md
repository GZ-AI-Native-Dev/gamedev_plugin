# Role-playing game

Choose a lived role, a place with recurring inhabitants and verbs that drive quests and
encounters. A language RPG could make register, commitments and evidence affect alliances,
access and bargaining. Stage the consequence as an action or change to the world.

Write `design/rpg.md`. **Role and party** describes distinct silhouettes, verbs and
abilities. **Quest and encounter structure** links geography, motives, objectives and response.
**Builds and progression** defines trade-offs, unlock order and two viable builds.
**Consequences and recovery** covers failure, alternate route and retention of prior choices.
A quest log with names and scores alone is too thin.

Author `game/data/archetypes.json`, `quests.json` and `encounters.json`. Graybox one town
or hub, one contested objective and a terminal state. Walk the slice with contrasting builds,
verify arrival and failure for each quest and preserve next-quest access after a setback.
Add quest and encounter packs as data and replay one old build through a world-state change.
At the slice exit, keep the complete, uncoached first-player route record with its elapsed time,
build and start/end conditions. Map later quests, alternate routes and consequences to at least
60 minutes of distinct active play. Count the shared hub route once. Play from the chapter
resolution into a next quest whose access, ally or approach changed.
Show one newly added data-backed quest or encounter reaching its intended outcome and
replay an existing seed to check that its prior outcome still holds.

## Content increments

Use the content pack for regions, NPCs, quest and item progression, and dialogue choices with
language checks and recovery branches. Apply the [JSON Schema](../content/rpg.schema.json) and
reference checks with the [Node authoring command](../content/README.md) before replaying the milestone.
