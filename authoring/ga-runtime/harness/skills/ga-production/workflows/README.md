# Choose a production workflow

Pick the row for the interaction the player repeats. Write its ID in `ga.json.workflow`.
Read the Markdown and its matching JSON beside the [shared contract](_base.json). Genre
cards describe the player's experience. Workflow IDs name the production evidence that proves
the loop. For a hybrid, use the workflow for the dominant verb and take additional exit checks
from the other genre as needed.

These detailed workflows support existing builds. Pipeline v2 uses the [playable slice](../SKILL.md) and adds content as data.
Use the workflow's graybox to prove the smallest complete loop, then give the slice enough
distinct routes, opponents or objectives to earn the hour. Play the between-run or between-stage
progression through to its effect on the next decision. Review the measured content inventory
and several uncoached runs before approving the next pack.

| Workflow ID | Primary game |
| --- | --- |
| [strategy-4x](strategy-4x.md) | A 4X campaign of discovery, expansion, institutional change, diplomacy and competing victories |
| [city-builder](city-builder.md) | District placement, geography, infrastructure, service failures and city growth |
| [rpg](rpg.md) | Role, party, quests, encounters and long-term character builds |
| [system-sandbox](system-sandbox.md) | Circuit or other system simulation, repeatable experiments and phase changes |
| [roguelite-run](roguelite-run.md) | Seeded runs, branching encounters, builds and reset or carryover |
| [turn-strategy](turn-strategy.md) | Turn-based tactics, unit counters, readable AI and spatial control |
| [action-realtime](action-realtime.md) | Real-time action, FPS, or MOBA roles, movement and contested space |
| [tower-defense](tower-defense.md) | Placement, threat waves, counters and an economy between waves |
| [management-sim](management-sim.md) | Resource allocation, stock and flow, operations and recovery |
| [branching-story](branching-story.md) | World actions route or rejoin scenes, with materially different outcomes |
| [logic-puzzle](logic-puzzle.md) | Discrete state puzzles with a reproducible solver |
| [platformer](platformer.md) | Spatial movement and authored reach margins |
| [timing-arcade](timing-arcade.md) | Periodic real-time actions scored against a clock or response window |
| [fishing](fishing.md) | Find water, choose tackle, read a bite and land a catch, from one pond to a fishing career |
| [builder-route](builder-route.md) | Placement and routing, logistics and production chains |
| [card-duel](card-duel.md) | Deck construction, deterministic effect order and counters |
| [investigation](investigation.md) | Collection and testing of evidence in a place, with competing explanations |


## Genre card routing

Card links point into the [genre library](../../ga-game-design/genres/README.md).

| Genre cards | Workflow ID |
| --- | --- |
| [4X](../../ga-game-design/genres/four-x.md) | `strategy-4x` |
| [City builder](../../ga-game-design/genres/city-builder.md) | `city-builder` for terrain, services and settlement growth. Use `builder-route` for connected routes and placement. |
| [Story RPG](../../ga-game-design/genres/story-rpg.md), [action RPG](../../ga-game-design/genres/action-rpg.md) | `rpg` for quests, character builds and long progression. Use `action-realtime` when movement and combat timing are the dominant risk. |
| [System sandbox](../../ga-game-design/genres/system-sandbox.md) | `system-sandbox` |
| [Roguelite](../../ga-game-design/genres/roguelite-run.md) | `roguelite-run` |
| [Turn-based tactics](../../ga-game-design/genres/turn-strategy.md), [auto-battler](../../ga-game-design/genres/auto-battler.md) | `turn-strategy` for placement and counters. Include a deterministic resolution replay for auto-battlers. |
| [FPS](../../ga-game-design/genres/fps.md), [MOBA](../../ga-game-design/genres/moba.md), [third-person action](../../ga-game-design/genres/third-person-action.md), [RTS](../../ga-game-design/genres/rts.md) | `action-realtime` for live positioning, timing and contested space. For RTS also check unit-command latency, economy and counter timing. |
| [Tower defense](../../ga-game-design/genres/tower-defense.md) | `tower-defense` |
| [Management sim](../../ga-game-design/genres/management-sim.md), [survival / crafting](../../ga-game-design/genres/survival-crafting.md) | `management-sim` for stock, flows and scarcity. Use `action-realtime` when physical survival under live pressure is the primary loop. |
| [Branching story](../../ga-game-design/genres/branching-story.md) | `branching-story` |
| [Logic puzzle](../../ga-game-design/genres/logic-puzzle.md) | `logic-puzzle` |
| [Platformer / metroidvania](../../ga-game-design/genres/platformer-metroidvania.md) | `platformer` |
| [Timing arcade](../../ga-game-design/genres/timing-arcade.md) | `timing-arcade` |
| [Racing](../../ga-game-design/genres/racing.md), [sports](../../ga-game-design/genres/sports.md) | `action-realtime` for continuous steering, positioning or contact. Use `timing-arcade` when the core verb is a timed press or release. |
| [Fishing](../../ga-game-design/genres/fishing.md) | `fishing` |
| [Production chain](../../ga-game-design/genres/production-chain.md) | `builder-route` for supply networks. Use `management-sim` when allocation dominates. |
| [Card duel](../../ga-game-design/genres/card-duel.md) | `card-duel` |
| [Investigation](../../ga-game-design/genres/investigation.md) | `investigation` |
