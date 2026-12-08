# Building and route logistics

## A small transit map under growing demand

- Sketch a hillside shuttle network with just a few vehicle types and scarce shared capacity. In seconds, draw a line and see passengers depart. Over minutes, add stations, redraw links and reassign vehicles. End the run when waiting queues exceed capacity, then retry with a new layout.
- Reassess bottlenecks as demand grows. Give short routes, separate services and transfer hubs different costs. Keep congestion predictable enough for a player to anticipate where the network will fail.
- Storyboard an opening that asks players to connect two stations and immediately shows what the line does. Use station shapes, line colours and moving vehicles as the interface. Generate a short sound from service events. Validate the same grammar on desktop and phone.
- Use a two-day prototype to test drawing, demand and queues together. Set the feature scope before porting, and test whether a newcomer can trace a queue to limited capacity.

Reference: Mini Metro’s legibility of a growing transit map.

## A profitable network built from one delivery

- Lay track, connect a station and watch the first vehicle set off. Let the player improve service over minutes by changing signals, turnaround and fleet size, then reinvest earnings in new routes and stations over the session.
- Onboard at a limestone-to-kiln delivery. Build the two stations, lay track and dispatch one vehicle before signalling the line. Pay by cargo, distance and travel time. Rate each station by cargo type so reliable service wins additional loads. Give subsidies expiration dates and let alternate cargo-distribution modes change which links a network needs.
- Shared track saves construction costs and can add waits or conflicts. Show vehicles and signals at track scale and a distribution overlay at network scale. Give players a reason to repair the first bottleneck before building farther out.
- Prove the local loop first, then revisit pathfinding, larger maps and multiplayer. Compare actual observed habits or a voluntary survey with the team's expectations before planning changes.

Reference: OpenTTD’s signal-managed shared track.

## Capacity you can trace at street level

- Dispatch a street-level freight service from stations, platforms, lines and vehicles. Place a stop and watch a delivery in seconds. In minutes, see if irregular service, conflicting platforms or unbalanced volumes cause a queue, then change one thing and watch again. Run the same system in free play and in a campaign grouped by region, era and objective.
- Let players change stop order, loading rules, platforms and fleet supply. Compare routes by frequency, throughput and profit. Make investment returns follow the route's actual traffic and expose difficulty settings for demand.
- Teach station placement first, then line management, then vehicle purchase in early missions. Hover a line or connected station to highlight it in the 3D view. Make a route warning focus its bottleneck. Use the map for the network and the street view for the affected vehicle.
- Carry feedback on infrastructure into the next playable build and retest alternate settings on the same dispatch route.

Reference: Transport Fever 2’s in-world route and platform diagnostics.

## Our rules

1. `first-delivery` Connect an origin and destination on the map. Show the first shipment loading, traveling and unloading. Use the next shipment to expose a real bottleneck.
2. `preview-the-link` Before placement, preview known grades, travel times, capacity or time windows. Run the link at the same spot and check that the model explains the preview and result.
3. `queue-on-map` Show queues, occupied routes and transfers where they occur. Check that the overview locates the troubled handoff and a closer view reveals the cause.
4. `route-tradeoff` Run two networks against the same demand. Check that at least one trade-off in time, price or reliability reverses between normal and peak demand.
5. `flow-by-rules` Trace the same goods through dispatch, transit, waiting, delivery and losses. Update vehicles, routes and stock from the same state.
6. `edit-live` Show which goods and vehicles a route change affects. Test the same change with a load and without one. Check both against the stated policy.
7. `disruption-recovery` After a timing shift, closure or demand spike with advance warning, let players reschedule, reroute or reduce loads. Leave evidence of local failures and time to recover.
8. `expansion-cost` Show the added service and explain the cost of expanding a line or buying more vehicles. Give reallocation of existing capacity a chance to beat a purchase.
9. `legible-map` On the busiest map, check that you can see what's moving, where it's queued and which line you can edit. Distinguish important categories with shape, texture or position as well as color.
10. `arrival-payoff` Show arrivals, full-load handoffs and contract results in the world. Keep changes along the route visible and show the next job the player can earn.
11. `peak-playtest` Run one shipment and one peak period in greybox.
12. `domain-loop` Apply real domain constraints to dispatch, transit and handoff. For cold-chain delivery, change capacity or transfer wait on the same route and check arrival condition and service against the model.
13. `shared-replay` Reproduce a delivery shift with the same demand and disruptions. Hold out whole cargo flows and hub layouts. Score arrival condition, punctuality and throughput.

## How domain rules enter the loop

A dispatcher checks waiting goods and their remaining thermal margin → links routes, assigns vehicles and reserves transfer slots → follows goods as they arrive and change vehicles → checks backlog, temperature margin and punctuality → adjusts the next shift. Use an explainable transport model and a simplified thermal model. Define load capacity, waits at stations and acceptable arrival conditions. Let players save routes and hubs that work across different shifts. [Vehicle capacity modeling](https://developers.google.com/optimization/routing/cvrp) · [Service time window modeling](https://developers.google.com/optimization/routing/vrptw) · [Fruit and vegetable distribution temperatures](https://www.fao.org/4/ae075e/ae075e14.htm)

The environment trains long-horizon dispatch and recovery with limited capacity. Vary overlapping demand, visible weather cues and handoff windows. Hold out whole combinations of maps, freight flows and disruptions. Expose the same information the player sees and score delivery timeliness, condition and actual throughput.
