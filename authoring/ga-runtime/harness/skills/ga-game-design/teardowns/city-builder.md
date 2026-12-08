# City building — Connect a road and watch a city grow

## Build a town that needs its neighbours

1. Shape terrain, place a town and establish regional specialization. Offer a detailed road view, a satellite view and a regional traffic view.
2. Draw roads and mark plots in seconds. Over minutes, grow connected zones and adjust supply and budgets. Over a session, make one town a specialized neighbour.
3. Build a utility or buy another town's surplus. Purchases require a connection, contract and renewal payment. Commutes depend on origins, destinations, transfers and walk distance.
4. Teach basics, terrain shaping, profit, large districts and traffic in separate playable plots, with one placement and one visible affected spot in the first minute. Let tutorials grow after completion.
5. Alternate vacant land and developed districts. Let players repair supply and cut spending before expanding. Warn before resetting a tutorial when that discards later changes.
6. Settle taxes, services and contracts monthly. Lower staffing reduces capacity and heavily loaded utilities wear faster. Sellers need surplus, buyers need a shortfall and funds, and price includes cost and profit.
7. Inspect freight and commuter routes from roads and buildings. Let players switch map scale, hide the toolbar and set music and effects independently.
8. Use roofs and road shapes overhead and quiet the base map when highlighting routes. Give each display layer a question it answers.
9. Revisit the regional traffic view with old saves to check display compatibility.
10. Test one layout with different neighbours and commute demands. Location should make the same drawing yield a different result.

Reference: SimCity 4’s regional utilities and commuter routes.

## A road is both a placement and a diagnostic

1. Build a playable transit model first, then expand city services around what vehicles do and leave an extension path for new content.
2. Drag a straight or curved road preview in seconds. Zone and connect services over minutes. Open tools and more land at population milestones.
3. Let draw direction determine one-way movement. Replay one bottleneck by adding a link and by separating the destinations of two vehicle types. Record access, congestion and costs.
4. Preview road ends, prices and invalid placement. Reveal zoning edges when a road lands and show a connected road, plot and service yielding growth.
5. Open new services, areas and zoning as population grows. Decide whether removing stuck vehicles gives useful recovery time or hides the challenge.
6. If the scale target is a million residents, test what skipped commuter trips mean for businesses and state the approximation. Use observed traffic when adjusting road behavior.
7. Put jams on roads, cost and placement limits beside construction, and service coverage in a map layer. Interpolate vehicle motion between slow simulation ticks.
8. Frame curvature, building height and traffic overhead. Use a quiet service overlay and show pollution both in the normal view and in its own layer.
9. Compare early lane choice with frequent mid-route changes at the same junction. Explain a long single-lane queue when drivers plan ahead.
10. Trace coverage through the network rather than a radius and make coloured diagnostics consistent with moving vehicles.

Reference: Cities: Skylines’ route-based traffic diagnostics.

## A shared deadline for heat, work and fuel

1. Ask a hill town to survive a severe cold front. Start with one shared heat source, housing with unequal exposure and civic rules that affect residents.
2. Assign work and place buildings in seconds. Over minutes, balance jobs, fuel and coverage. Over a session, prepare for a major storm and show the costs to individual households.
3. Split scarce workers between resources. Broader heating coverage consumes tomorrow's fuel reserve. Give civic rules a cooldown and a choice about whether to invoke them after passage.
4. Frame building around the heater. Teach ignition, housing and fuel stock before introducing a conflict between residents.
5. Make building times and the forecast share a calendar. Let players try another day under an approaching storm, then offer alternative scenarios and an endless mode if the model supports them.
6. Budget labor, heat, supply and time. Test what shortages do to different households in internal and outside sessions.
7. Show the heater working through light and visible vapour, project its coverage onto the buildings and show individual social outcomes. Use a ticking rhythm and descending strings at the final temperature drop.
8. Reserve warm orange for heat against cool blue-grey surroundings. On a controller, put radial choices within thumb reach and align them with the heat-ring layout.
9. Use a paper prototype to test adaptation and social resource conflicts before expanding the building list. Retest the same deadline with different policies.
10. Verify that heat, labor and resident decisions affect one another. Inspect separate household outcomes instead of reducing each incident to one approval score.

Reference: Frostpunk’s heat coverage and shared cold deadline.

## Our rules — Have the lead reviewer fix a street

The citations give the basis for these rules. Use existing acceptance checks. Have the lead play one run through the opening, first peak, repair and season end.

1. **Start with a gap players can connect.** Complete a road or service connection within 30 seconds of a cold start. Show changes in residents, traffic or pipes at that connection.  · [Project pipeline](../../../README.md)
2. **Make terrain readable on the first screen.** Before building, show existing roads, elevation, entrances and restricted land. The same budget should favor different routes on two terrains.  · [Urban runoff research](https://www.usgs.gov/water-science-school/science/impervious-surfaces-and-flooding)
3. **Build previews from the real rules.** Preview placement, cost, access, direction and relevant coverage or elevation on the ground. Try a legal and illegal link. Match the outcome and rejection reason to the preview.
4. **Show residents responding to construction.** In a zoning game, satisfy actual access and service needs, then show people moving in and going out. Verify use in direct placement too. An inaccessible building should show an empty frontage, lack of traffic or suspended operation.
5. **Put failures at the node.** Have the lead follow a queue, flood or outage to its cause. Highlight only the network under inspection while keeping landmarks and the selection visible. After a correct fix, show the problem clearing in place.
6. **Stress the layout with peak demand.** Compare ordinary and peak flow on one street and watch the affected residents or commuters. Verify that expansion alone and fixing the network first are both feasible and leave different costs and service gaps.
7. **Offer two viable infrastructure plans.** On one map, compare adding capacity with changing demand, or raising roads with reserving water storage. Show at least two explainable trade-offs. Let a second map challenge the usual winner.  · [Green streets handbook](https://www.epa.gov/sites/default/files/2021-04/documents/green_streets_design_manual_feb_2021_web_res_small_508.pdf#page=8)
8. **Account for a full maintenance cycle.** Show construction cost, recurring upkeep, payee and next settlement. Have the lead compare two build orders to see whether saving early squeezes later capacity.
9. **Allow local damage control.** Show a warning before the risk arrives. On the same map, let players clear a bottleneck and restore one district before paying for a lasting fix. Preserve money, time or service lost to the failure.
10. **Unlock tools with new problems.** After a working road network passes, add a tool that addresses a new bottleneck. A new district keeps old network load while changing terrain, season or supply.
11. **Keep landmarks across zoom levels.** On desktop and phone in Simplified Chinese and English, check that near views show objects and actions while distant views show boundaries, main routes and risks. Use flow direction, silhouettes and brightness for world feedback and expand the interface as needed for an action. [Project pipeline](../../../README.md)
12. **Stage key moments on the ground.** When a road opens, power returns or a district recovers after rain, send movement, light and sound out from the node, then return control. Check that the event is recognizable with sound and text off.  · [Project pipeline](../../../README.md)
13. **Build one city block players can repair.** Use greybox replays of one fault to compare terrain and road networks. Record a blind tester's first correct connection, diagnosis and repair. Add districts and assets after confirming city behavior drives the actions. [Project pipeline](../../../README.md)
14. **Give people and agents the same planning task.** Tier by terrain, demand and peaks, and hold out landforms and networks. Show only measurements and forecasts available at the time. Verify service, budget and season-end losses under city rules shared by browser and headless play.
15. **Check site selection on held-out maps.** Compare informed planning and random placement under the same conditions. In internal replay, equalize infiltration rates or remove capacity differences on chosen network edges. Keep service and budget scoring and check whether the original advantage shrinks. Give players only in-world evidence and usable tools. [Green streets handbook](https://www.epa.gov/sites/default/files/2021-04/documents/green_streets_design_manual_feb_2021_web_res_small_508.pdf#page=8) · [Project pipeline](../../../README.md)

## How real domain rules enter play

In a river-valley district, the player is a planner who builds roads, preserves permeable ground and adds drainage and storage. Pavement speeds surface runoff. Grades and drain connections set its path. Storage delays release and has a capacity limit. Show which road or shop floods and whether an urgently needed vehicle can reach it. Low ground is cheap to build on in this scenario. Verify actual watershed parameters for the chosen place. [Urban runoff research](https://www.usgs.gov/water-science-school/science/impervious-surfaces-and-flooding) · [Green streets handbook](https://www.epa.gov/sites/default/files/2021-04/documents/green_streets_design_manual_feb_2021_web_res_small_508.pdf#page=8)

Fix rainfall over time, budget and resident demand. Compare paving all low ground with reserving storage while meeting the same access goal. Replay water flowing downhill, collecting at an actual downstream restriction and receding. Move the start to higher ground or extend the rain to find when the better plan changes. Score how long key segments remain usable, what floods and what money remains. [Urban runoff research](https://www.usgs.gov/water-science-school/science/impervious-surfaces-and-flooding) · [Green streets handbook](https://www.epa.gov/sites/default/files/2021-04/documents/green_streets_design_manual_feb_2021_web_res_small_508.pdf#page=8) · [Project pipeline](../../../README.md)
