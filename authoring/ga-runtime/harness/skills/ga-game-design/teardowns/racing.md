# Racing

## Two skill levels can contest the same corner

1. Use optional steering assist and speed classes so new and expert racers can share one yard course. Give surface and pickup choices consequences for both.
2. Steer, drift and react to a pickup in seconds. Revise passes across laps and link several finite races into a cup.
3. Decide between finishing a drift and correcting the line. Use a pickup now or hold it for another distance.
4. Offer steering assistance for the first drive so the player can learn bends, steering and catching others.
5. Range from slow speed classes to a fast 200 cc class, and add mirrored routes and time trials.
6. Budget position, timing and one pickup slot. Check a comeback rule against equal pickups before deciding how much ground can be recovered.
7. Use sparks during a drift and a boost on exit. Keep the road ahead visible and show interruptions from nearby pickups.
8. Keep milestones and surface changes on course. Put rank on the edge and keep opponents and the next bend readable.
9. Test a tilted or low-gravity segment where contact gives a small boost instead of the same result as flat-road contact. Retest how each affects lines and passing.
10. Verify newcomers stay in the pack and experts gain repeatedly on the same item schedule.

Reference: Mario Kart 8 Deluxe’s optional steering and readable drift feedback.

## Repeat a sector with the speed it had before

1. Build a time-trial course with simple four-direction input, fast restarts and shared creation and competition.
2. Steer, jump, land and correct. Compare the same sector and a personal-best ghost over minutes. Chase medals and daily or seasonal routes over sessions.
3. Trade a safer launch angle against faster entry. Let surfaces and special track pieces change the cost.
4. Put a newcomer straight on the road. Use respawns, ghost and medals to teach without detours.
5. Let a sector restart preserve speed and show the ghost. Add daily races and seasonal sets for return play.
6. Treat attempt time, speed and results as resources. Expand creation and track access independently of vehicle handling.
7. Align the ghost with the player's reset so time lost in one corner is visible.
8. Give edges, banks and materials strong shape cues at speed. Reserve spectacle for space outside the next line.
9. Observe what happens when a fixed campaign runs out. Test community-reviewed daily routes and polish editing and competition together.
10. Ask a player to point to where the time loss begins on one repeated sector.

Reference: Trackmania’s sector restart with a personal-best ghost.

## Braking changes what the tyres can do next

1. At a fictional hill-course practice day, ground the driver's decisions in tyre grip and a measured track. Survey geometry and talk to drivers about which observations matter.
2. Brake, steer and apply throttle in seconds. Repeat laps and compare runs over minutes. Drive a time trial, race or career event over a session.
3. Model tyre temperature, flat spots and blistering, and give different cars different aero or energy recovery. An error can affect the next section.
4. Offer free practice, selectable assists and supported control devices before asking for a scored lap.
5. Use assists to enter the same physics and extend practice to a trial, race and career milestone.
6. Budget contact, tyre state, energy and setup time. Compare results with driver observations and measured track behavior.
7. Use force feedback and the driving view to convey steering load, with instrumentation for a controlled comparison.
8. Preserve track elevation and give the road most of the cockpit view.
9. Retest geometry, vehicle and driver inputs together after changes. Keep a comparable lap for each iteration.
10. Drive the same corner with two braking inputs and check curb response, tyre noise and exit speed before reading telemetry.

Reference: Assetto Corsa’s tyre response to braking and cornering.

## Our rules

Use these checks in greybox and slice playtests.

1. **first-bend** Reach a readable bend within 30 seconds. Let players feel the effect of braking or changing line there.
2. **brake-to-turn** Compare two braking points with the same car and bend. Verify that entry changes the line, risk of losing control or exit speed.
3. **quick-reset** Allow a direct restart or reset to a safe spot. Keep sector order and timing valid. In endurance play, give recovery a cost players can manage.
4. **engine-pitch** Drive tire noise, engine pitch or equivalent feedback from vehicle state. Check that slip and contact still read with sound off.
5. **surface-telegraph** Signal grip changes in the surface or scene before arrival. With the same starting speed and line, verify that useful inputs change between wet and dry.
6. **fair-overtake** Replay two passing spots under the same conditions. Opponents, items or assists should allow a comeback, and skilled lines should still pay off repeatedly.
7. **read-the-miss** Give slip, collision and a missed line distinct feedback. Use a ghost, split time or short replay to locate lost time.
8. **events-teach** Start with a slower or free run. Then use the same skill on a new bend, surface or contested line. Vary choices as well as speed class.
9. **tuning-tradeoffs** Include setup adjustments only if they affect driving decisions. Test two sectors with opposite demands and check that a setup's advantage reverses.
10. **road-first** Frame the next bend and other drivers together. Keep speed and rank at the edge. Check road edges in both languages with reduced motion and stage the finish in the scene.
11. **one-car-first** Test one car, one sector and two grip conditions. Keep the comparison that reverses the results, then add cars and career.
12. **sector-verifier** Train early braking and control across surfaces headlessly. Hold out corner combinations and surface layouts. Verify sector order and time and withhold unseen surface state.

### How to judge the playable slice

Drive the same car in dry and wet conditions, then review a ghost or split delta. A reviewer should identify the problem corner from road edges, tire noise and body motion. Skilled lines should give a consistent sector advantage on held-out tracks against fixed-throttle or car-following baselines.

## How domain rules determine sector time

Start with the relationship between corner shape, speed and tire grip. On a suitable surface and in the relevant speed range, turning and braking share limited grip. Combining too much of both causes a slide that players should hear or see and be able to correct. Before release, fix the car, line and starting speed and compare braking points. Change how slippery the surface is and check whether the best braking point and exit speed shift. State which details of racing the model omits. [Vehicle dynamics study](https://research.chalmers.se/en/publication/244369)
