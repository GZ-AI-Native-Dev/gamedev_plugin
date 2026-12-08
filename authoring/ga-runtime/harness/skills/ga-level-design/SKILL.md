---
name: ga-level-design
description: Design the opening, encounters, routes, difficulty and rewards for a Game-Anything game. Use after choosing the core activity and genre, and when adding playable levels, cases or cards through JSON. Covers the level editor, content lint and handoff to browser and headless play. Not for choosing a genre or sourcing the domain rules.
---

# Level and encounter design

Start from the role, verb and stakes in [activity first](../ga-game-design/references/activity-first.md). Choose a real domain rule that changes how the player acts. Put a clear goal and a safe first attempt in the scene. The first level can say which object to touch and what the action does. Let the player discover why a choice works through the world's response.

1. **Choose a first level and a finale.** Copy the structure of a pattern for the game's family from [Encounter patterns](references/encounter-patterns.md). Name what the player can do, their likely mistake, the feedback, and the outcome the rule actually decides. In the opening, introduce one idea and give the player an immediate retry or undo. Make the core action possible within 30 seconds.
2. **Build the middle from a variation, a twist and a combination.** Change one condition at a time at first. Give the player a breather after a peak, then put previously seen mechanics together in the finale. Put mastery off the main route and give it a reason to exist. Use the family reference to pick one pressure knob and a reward schedule.
3. **Put repeatable content in JSON.** Follow [Content as data](references/content-as-data.md) for stable IDs, translation keys, deterministic compilation and runtime verification. Keep the planned beats in `design/levels.json`. Report the active beat with `window.__GA__.phase()` and resolve the displayed goal from the active locale table. Put playable routes, cases and cards in `game/data/`.
4. **Play the first minute and the result before tuning.** Watch a newcomer try a normal build without coaching. Record time to first intended action, the first confusion or retry, and whether the player can explain the result. Replay fixed seeds and log clear rates, time in each beat or pressure at checkpoints, and choices across viable builds. Change the scene, order or rule feedback when a numeric adjustment would leave the confusion intact.

For the current beat schema and existing diagnostics, use [Level plan and measurement](references/levels-json-and-gates.md). Start with `teach` at difficulty 1 or 2. Introduce no more than two concepts in a later beat, put dependencies before first use, and complete the planned duration. A persistent campaign can measure turn pressure instead of discrete beat losses. Keep diagnostics internal to the six player-facing checks.

Read [spatial design](references/spatial.md) for routes and sightlines, [difficulty](references/difficulty.md) for measurement and seed selection, [balance and economy](references/balance-and-economy.md) for rewards and dominant options, and [playtest review](references/review-and-playtest.md) for repair. [Beats and skill atoms](references/beats-and-skill-atoms.md) helps when a domain rule needs several actions before the player can use it. [Pacing](references/pacing.md) has timing worksheets for longer runs.

## Edit and test

From the repo root, try the [Ridge Dispatch demo](examples/ridge-dispatch/) with
`npx ga edit "$(npx ga where)/skills/ga-level-design/examples/ridge-dispatch"`. Open the printed
address, choose **Playable levels**, then use **Test draft** to walk the route in the preview.

Run `npx ga edit <game-dir>` and open its loopback URL. In **Playable levels**, select a level and place points on the route map. Select a point and choose **Connect path** to create a one-way link. Select the points that mark the start and finish. The editor shows how to repair broken routes and early difficulty steps. **Test draft** runs the working copy in a game that supports draft play. Move through the actual game to the result before using **Review changes** and **Save file**. The language menu changes the editor and game preview while preserving your edits.

In **Level plan**, edit beats and turn-pressure checkpoints. **Measure draft** runs the existing difficulty check against the draft plan and the current playable build. After saving content compiled into the game, run the game's data build and reload the preview. `npx ga content check <game-dir>` checks the same documents without opening the editor.
