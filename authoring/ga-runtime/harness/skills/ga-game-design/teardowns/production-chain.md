# Production chains — From carrying one part to running a whole line

## Grow one handoff into a full line

1. Put a stranded workshop crew in charge of rebuilding a supply line. Trial the opening against open construction and cut introductory branches that delay the same core decisions.
2. Lay and turn a belt, then have one transfer arm pass a part. Over minutes, link extraction, processing, transport and consumption. Over a run, scale production to supply a dispatch.
3. Compare belts with direct transfer. Let productivity upgrades save raw materials while using more power and processing time; reaching the old rate may require parallel machines.
4. Use five short stages from gathering to automation. Practice picking up and placing once, and let the next action work without a story prompt.
5. Make research orders connect new materials, rates and machines. Let later automation reduce repeat building. Avoid discarding a working line when moving maps, and teach a familiar overflow buffer before introducing a recipe with multiple outputs.
6. Budget raw material, rates, power and build time. Use recipe tables to compare ore, fuel and upgrade costs. Track jumps in demand separately from jumps in complexity.
7. Keep parts, transfer arms, belts and stations in the same view. Distinguish operating locations through local machine sounds and changing ambience.
8. Use clear angled silhouettes overhead and small moving parts up close. Leave space to trace belts and identify which port is idle.
9. Test onboarding for softlocks and update the editor through the same logic as play. Compare campaign prototypes before investing in separate maps.
10. Make machine rates different enough to force a choice, and get to the first automatic handoff quickly.

Reference: Factorio’s physical flow from manual gathering to automation.

## Build a line you can walk and diagnose

1. Have a glassworks surveyor walk from quiet terrain into a line they built. Leave space to think and make machinery audible against the outdoor bed.
2. Aim at a port, attach a belt and see a part move. Walk the power and production chain to see why it waits. Across a run, finish phases, grow rates and explore farther for resources.
3. Compare vehicles with fixed belts over rough terrain, including setup and operating costs. Offer alternate recipes. Let several researched options be inspected before requiring a commitment.
4. Give the first training tier a hand-fed station and immediately let the player automate one connection.
5. Unlock tools, vehicles and recipes through phase deliveries. Let exploration break up rebuilds and automate refuelling for early power to reduce repeated chores.
6. Compare resource distribution, step changes in mid- and late-game recipe complexity and which power sources remain competitive. Collect real play data before attributing any balance effect.
7. Show both connection ends and parts moving in first person. Make local machines distinct by ear and show inputs and outputs per minute, with a preview of running faster.
8. Use familiar natural silhouettes and simpler distant materials. Keep ports clear close up and let distant machine clusters identify where a player is headed.
9. Compare prototypes internally. Allow temporary connections for the early proof, then revise them for release and revisit older mechanics using player feedback.
10. Make long-distance layout change material and power decisions, and check that automation actually removes trips.

Reference: Satisfactory’s walkable production and port connections.

## Rearranging a line is a useful outcome

1. Set a ceramics plant on floating platforms with no enemies or timers. Use open machinery so the player can diagnose a process at multiple zoom levels.
2. Attach a belt and see a part rotate or stack. Over minutes, meet a target and replicate useful stations. Over a session, connect several platforms and save reusable plans.
3. Let different layouts produce the same shape. Trade layers, platform area, belt rate and long-distance transport. Let a fragile part break on an unsupported drop.
4. Deliver a requested blank on one belt, then introduce processing and layered platforms. Show whether an item counts as a delivery in the preview and shorten any tutorial detour.
5. Introduce stations, plans, platforms, trains and wiring at milestones. Keep undo and redo. Reuse shapes in later targets so the previous line stays valuable.
6. Make machines free to place and budget throughput, area and progression resources. Test whether players can navigate research and keep useful lines, then adjust branching rewards.
7. Use cutaways, visible floors, ports, parts and output previews. Show target match, add near-range machine sounds and keep unlock animation brief.
8. Separate station jobs through size, silhouette, contrast and colour. Distinguish solid and liquid launchers and let players see what is in their belts and pipes.
9. Release stations in usable sets so a painter arrives with a way to supply paint. Try four research structures when alternatives matter, and test the short opening in each.
10. Make new deliveries add a layout constraint, while keeping enough earlier work to reward a reusable solution.

Reference: shapez 2’s low-cost layout rework and visible flow.

## Our rules — Have the lead reviewer rescue a line

The citations give the basis for these project rules. Use the existing acceptance checks and have the lead play through first delivery, a bottleneck fix and final shipment.

1. **Start with a physical handoff.** Within 30 seconds, feed one part into the first station or repair an existing break. In the first minute, compare one pass by hand and one by machine.  · [Project pipeline](../../../README.md)
2. **Run the smallest complete line.** Include at least two processes at different rates, one finite buffer and one receiving point. Count delivery only after an actual object passes through. [Serial production line study](https://pure.tue.nl/ws/files/3222567/694464.pdf)
3. **Make connections readable.** Preview direction, compatibility, endpoint and meaningful costs at the port before placement. Try a forward and a reversed link, watch whether parts pass and explain rejection at the mismatch.
4. **Distinguish four states.** Starved, blocked, processing and stopped each need a pose or local shape as well as any color. With numbers hidden, have the lead point to the first port to inspect.  · [Serial production line study](https://pure.tue.nl/ws/files/3222567/694464.pdf)
5. **Reconcile rates and accepted units.** Show known cycle times and measured output. Track inputs, work in progress, accepted parts, rejects and shipments over a period. Decrement outstanding orders only on valid deliveries.  · [Serial production line study](https://pure.tue.nl/ws/files/3222567/694464.pdf)
6. **Compare two diagnoses with the same input.** Speed up upstream blindly or expand the actual bottleneck. Use accumulation, idle time and deliveries to show the difference. Change the order mix and check that the bottleneck can move. [Bottleneck diagnosis research](https://doi.org/10.1155/S1024123X96000348) · [Serial production line study](https://pure.tue.nl/ws/files/3222567/694464.pdf)
7. **Give costs operational consequences.** For trades, charge for materials, labor, transport or storage and settle actual deliverables. In a game without trade, budget space, stations or flow. Compare two runs to check that stockpiling or adding machines blindly cannot always win. [Project pipeline](../../../README.md)
8. **Unlock tools in working sets.** Give a new process usable inputs and outputs. Have the next order reuse one section of the line and add a constraint. Check that players use both old skills and equipment.
9. **Leave room to rebuild.** Show the time or money spent reversing, reconnecting, bypassing or changing shifts. Let players locate and fix one small first-order mistake on the spot. Give later faults warnings and ways to isolate them.
10. **Make automation save inputs.** Replay the first manual and machine deliveries and compare input count and delivered output. Once layouts stabilize, reuse them with previewable batch tools while keeping access and supply constraints.
11. **Keep parts visible at machines.** Close up, distinguish intake, processing and output. From afar, trace branches and queues. Keep action points in both languages on desktop and phone. Layer sounds by source and distance. [Project pipeline](../../../README.md)
12. **Deliver the first success in the scene.** Follow a part from feed to shipping with a short shot and in-world audio, then return control. With text and sound off, check that goods and queues still distinguish success from a stall.  · [Project pipeline](../../../README.md)
13. **Measure blocking before expanding the line.** In greybox, run several batches, one reroute and one pressure change. Compare output, work in progress and blocked time. Record the first correct fix and aimless waiting in blind play. Fix causes before expanding recipes. [Bottleneck diagnosis research](https://doi.org/10.1155/S1024123X96000348) · [Project pipeline](../../../README.md)
14. **Train people and agents on the same line.** Tier station topology, batches, deadlines and buffers. Hold out orders and layouts. Policies read only visible inventory and arrival cues. Verify accepted deliveries, material budget and deadlines. Use the same rules for live delivery and replay.
15. **Let process knowledge improve delivery.** On the same held-out tasks, compare bottleneck-aware, random and upstream-only speedup policies. In internal replay, equalize only the effective rates of the tested processes. Keep order, acceptance and budget rules and check whether the informed advantage shrinks. Show players on-site flow and delivery results. [Bottleneck diagnosis research](https://doi.org/10.1155/S1024123X96000348) · [Project pipeline](../../../README.md)

## How real domain rules enter play

Try a filling line for returnable beverage bottles. Players wash, fill, pack and ship. Stations have maximum rates. Full buffers can block upstream work and empty ones starve downstream work. The real example uses a belt as a buffer. Model discrete bottles and batches and source the equipment rates, quality standards, costs and deadlines from the selected line. [Serial production line study](https://pure.tue.nl/ws/files/3222567/694464.pdf)

Run the same arrivals and orders twice. Speed up washing alone. If packing is still the limit, the queue fills first and long-run valid shipments remain limited by packing. Then add a packing shift or parallel station and replay the queue clearing and the new bottleneck. For a brief mismatch, try a larger buffer with the same machines. Change the order set to see when it stops working. Carry shipments, backorders and rework into the next stage. [Serial production line study](https://pure.tue.nl/ws/files/3222567/694464.pdf) · [Bottleneck diagnosis research](https://doi.org/10.1155/S1024123X96000348) · [Project pipeline](../../../README.md)
