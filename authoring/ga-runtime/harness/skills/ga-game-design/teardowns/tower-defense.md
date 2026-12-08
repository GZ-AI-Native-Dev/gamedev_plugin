# Tower defense

## The same budget grows income or covers a lane

1. Defend a familiar workshop from visible rolling hazards. Give a newcomer a plain goal and an expert competing priorities.
2. Collect energy, place a device and watch a lane in seconds. Over minutes, develop supply and protection. Carry new tools to another surface or route.
3. Spend on force now or energy production for later. Give lanes scarce tiles and slots. Let threats bridge gaps or float over shallow obstacles.
4. Place one device and show its direction and the approaching threat. If players routinely place too far forward, give a local hint and introduce later steps gradually.
5. Vary conditions through day, night, flooded lanes and elevated routes, then offer survival and puzzle variants.
6. Charge the same budget for production and immediate defense. Keep progression investments separate and watch a player new to the genre use the tutorial.
7. Show the first projectile and first contact with the defense along the same lane.
8. Frame the destination and mark placements on the ground. Give emitters a distinctive opening and shield carriers a distinct outline.
9. Use a first-run test to compare the tutorial techniques and revise one cue at the point of confusion.
10. Ask why the player chose production in one run and immediate coverage in the next with the same budget.

Reference: Plants vs. Zombies’ production-versus-defense choices by lane.

## A route and its emergency response stay visible

1. Use four basic devices, a temporary crew and a short area effect on a living dispatch map.
2. Place a device, move workers and cover a breach in seconds. Over waves, read the next group, handle junctions and time upgrades. Open a new map route after the result.
3. Limit device sites. Let a crew slow arrivals while ranged devices cover a space. Spend emergency workers now or keep them for stragglers.
4. Show fixed sites along the route together with moving hazards. Teach a placement and then an emergency assignment.
5. Author arrival order and timing to change pressure between waves. Use challenge variants to change the same map.
6. Compare a new position, an upgrade and support with the same between-wave budget.
7. Show workers physically holding a line and distinguish close contact, ranged hits and movement.
8. Frame junctions with overhead miniatures, keeping responders legible amid idle detail.
9. Prove wave timing in a small browser build before expanding to other devices and a larger map set. Preserve authored arrival order when expanding.
10. Test the same map with deliberate and random pressures and check that the authored version teaches why the next decision matters.

Reference: Kingdom Rush’s authored waves at visible junctions.

## Upgrade paths solve different problems

1. Give a sorting map three upgrade paths, a named crew leader and distinct maps, plus large challenges and optional fast-forward.
2. Place equipment, use an ability and see packages lose layers. Save or upgrade over waves, then retry under changed conditions or try another route.
3. Compare reliable early coverage with saving for a scarce upgrade. Make pierce and special-threat handling compete with other branches.
4. Start on a low tier with clear placement and show the first special condition after the first routine wave.
5. Establish expectations in standard waves. Change spawns and restrictions in large, linked or custom challenges, with a clear mode-specific retry rule.
6. When a top-tier upgrade dominates, compare its price with similar roles. Retest reverting a weaker control effect independently to learn what actually changed.
7. Show removed layers and the surviving queue. At slow speed, check whether pierce affects targets farther back.
8. Give routes, equipment and hazard types distinct shapes and colours. Keep critical targets recognizable as effect density grows.
9. Let players try community scenarios and record the rationale for balance changes.
10. Test each branch on two target types and two bends and require the better choice to change.

Reference: Bloons TD 6’s specialist upgrade paths.

## Our rules

Use these checks in greybox and slice playtests.

1. **first-placement** Show the entrance, exit and a good tower site on the first screen. Within the first minute, let players place a tower and watch it stop an incoming target.
2. **placement-preview** Before placing a tower, preview price, usable angles and occlusion on the ground. Show which stretch of route the placement adds.
3. **enemy-mix** Preview enemy types through silhouettes, gait or in-world cues. Check that two previews favor different layouts on the same budget.
4. **wave-breath** Leave a skippable repair period between waves. In continuous play, make construction windows visible early enough to use.
5. **output-has-cause** Use tight bends, junctions or obstructions so range, phase and time available for service affect interception. Test the same tower in a different position.
6. **budget-competes** Give players at least one choice between reinforcing a weak route, saving for a key upgrade and opening a new position with the same money. Compare opportunity costs after the wave.
7. **roles-combine** Provide at least two roles that work together. Use a comparison wave to verify that stacking one tower cannot handle everything on the same budget.
8. **manual-waves** Hand-design three waves to teach coverage, a short surge and mixed pressure in that order. Keep explainable combination rules when generating later waves.
9. **leak-readable** Mark the route and failure point when an enemy gets through. Check that players can tell a coverage gap from a blockage or a timing failure. Offer a direct retry at the result.
10. **battlefield-first** On desktop and phone in both languages, check that a busy wave leaves tower sites, threats, hits and the exit readable. End the clear with a scene change and a short sound.
11. **one-map-first** Before adding towers, blind-test one map players can win or lose. Record the first bad placement and what prompts a change. Replay it before adding levels.
12. **wave-verifier** Use headless play to train resource allocation across waves. Hold out route and arrival combinations. Fix the starting budget to compare informed and one-tower policies, then verify the protected point and leaks at the end.

### How to judge the playable slice

Ask the reviewer to place towers blind, watch a leak and set up the same wave again. They should identify the overloaded section, explain a fix and find the exit with the screen full. Replay a single-tower stack and a complementary layout on the same seed and budget.

## How domain rules decide what gets through

Build an original tower defense game around a sorting station. Parcels enter through different gates and bends. Scanner arms only work within reach, and sorting must finish before a parcel leaves coverage. Service rate, arrival spacing and a short buffer determine backlog or misses. Keep the total arrivals fixed, change the timing and routes of surges, and compare splitting the equipment with overlapping it at a junction. Keep the causal links between capacity and timing in the simplified model. [Queueing model](https://disco.ethz.ch/courses/hs15/des/lectures/des_chapter6.pdf)
