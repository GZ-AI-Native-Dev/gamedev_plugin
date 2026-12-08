# Multiplayer online battle arenas (MOBA)

## Five roles with immediate counterplay

- Make each role matter in a five-player salvage contest. Reposition, claim the last hit or use a readable ability. Across waves, use levels and purchases to decide whether to hold a lane or rotate. Convert that advantage into sites, towers and the opposing base by the end of the match.
- Let currency buy equipment and XP unlock abilities. Push behind a wave, split the map or leave a fight when the timing changes. Small effects can resolve directly. Give large effects proportionately longer or clearer opportunities to respond.
- Teach base, wave, tower and player role in order. Keep facing and each role's defining silhouette legible in crowded fights. Match effect boundaries to hit areas, grade cue prominence by consequence and apply the same test to alternate outfits.
- Compare wins, picks and bans across average, skilled, elite and professional play when samples support it. Use mastery curves for new roles and test alternate effects in a busy fight.

Reference: League of Legends’ counterplay windows and effect hierarchy.

## Rotation choices at the map edges

- Put timed resources at the edge of a railway relay map and add a passage between two far corners. Let a player aim or cast for immediate feedback, then turn gaps in waves and purchases into a rotation, control useful territory and convert that control into a team delivery.
- Let item and skill order change viable roles. Show edge reward timing and distribution rules. Let one shared objective grant an upgrade to a teammate with low net worth. Move a larger contest between announced locations so players check the minimap and the surrounding routes before committing.
- Add bots and role tryouts, keep build guides available in a match and let a coach see the trainee's view and draw on the ground or minimap. Use ground markers for immediate choices, the minimap for rotations, and the HUD for readiness.
- Test altered paths, resources and abilities together, then replay one wave to see how each change affects lane coverage, rotation or grouping.

Reference: Dota 2’s edge objectives and corner passages.

## A shared level with real lane costs

- Give a team of levee crews shared XP and talent tiers, including support players. Cover lanes for XP, break off for a camp or a rotating objective and push after securing the objective. End the match at the opposing core. Build seven battlegrounds around different objective-to-lane relationships if the project reaches that scope.
- Make abandoning a lane cost the whole team. Adjust wave damage, structure ammunition and objective timing in playtests if the laning phase ends too early or a lead cannot threaten structures. Test removing standalone towers and tower ammunition on one map before making the change general.
- Teach structures, waves and shared XP before map objectives. Give captured equipment a physical consequence, such as a pump crew that follows a lane and opens its next barrier. Use a visible cue where that event occurs.

Reference: Heroes of the Storm’s shared XP and lane objectives.

## Our rules

1. `first-wave` Start by having the player advance with an allied wave, cover the lane or cast once, and immediately see the effect on the lane.
2. `ability-keys` Keep ability slots fixed. Compare aiming, preview and resolution for ground area and facing. Show a persistent boundary for lasting area effects.
3. `bot-heroes` Set up a push, a retreat and an objective contest. Check that bots respond at readable locations and for understandable reasons. Apply the same team rules with all-human seats.
4. `ping-the-team` Place signals on the actual rally point or objective. Teammates should answer whether they can get there. Skip team signals in solo mechanics practice when appropriate.
5. `rotation-cost` Try holding the same wave and leaving to help. Show a cost at both locations and test at least two situations where the better choice reverses.
6. `convert-pressure` After repelling an opponent, let the time advantage turn into a tower, route or contested asset. Map objectives must also affect the next push.
7. `counterplay` Give every high-impact ability a perceptible warning and one viable response. Give teams a strategy to avoid each strong hero's advantage.
8. `fight-read` In the busiest team fight, check whether silhouette, direction, sound and ground shapes identify the most dangerous ability. Give hit areas visual priority over decorative effects.
9. `advantage-window` Compare a lead and a deficit and identify when each side can act. Give the leading side a way to convert its lead and the trailing side a chance to earn value through a sensible trade-off.
10. `resolve-match` Run a short match through wave contact, a contest, a push and a result. Show the final change in the world and trace how the winning objective was achieved.
11. `mirror-playtest` On the same seed, swap map sides, roles and teammate policies. Record when the advantage reaches an objective and check whether each team can read why it lost.
12. `domain-loop` Fix observable real domain constraints first. In a delivery race, change transit capacity or handoff windows and check that the same team split and ability order produce different returns.
13. `shared-replay` Give each seat the map its team can see. Hold out whole maps and opponent policies, swap sides on the same seed and score the actual push objective.

## How domain rules enter the loop

A delivery-race captain reads the transfer queue → assigns runners to two relay points → predicts when routes will open and signals → sees the shipment advance or miss its handoff → uses the freed route to claim a point. One map model governs collisions, transit capacity and handoff times. Contests change how the network can be used next. Team roles and new venues let experienced players return with a different assignment. [Capacity-constrained scheduling](https://developers.google.com/optimization/routing/cvrp) · [Scheduling with time windows](https://developers.google.com/optimization/routing/vrptw)

The environment trains coordination timing and the opportunity cost of rotations under local information. Team policies can play each other. Hold out whole maps and opponents, and swap seats on the same seed. Expose only the team's visible state and score the actual base or handoff objective.
