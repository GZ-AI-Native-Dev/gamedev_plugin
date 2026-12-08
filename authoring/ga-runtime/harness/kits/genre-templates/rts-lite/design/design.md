# Two culverts and one forecast

You run the yard crew at a hillside pass. Haul parts, put in permanent culverts and dispatch pumps while water is still above the road. Both crossings take a hit at the crest. A pump at the dry crossing cannot do anything for the one that floods.

- Start with the near pile and build west. Decide whether to shore up the east approach immediately or fill the parts reserve.
- The near pile runs out. The far pile has no load cap and takes longer to reach. Sending the hauler to build interrupts its supply run.
- The scout pump can arrive in fewer ticks. The rig takes longer to travel and handles more flow once in position. A reroute costs another part allocation and one tick.
- The next forecast is announced immediately after each surge, and upcoming flow can swap sides. Reserve parts and keep the correct side accessible.
- Each dry crossing earns a point. The final crest resolves the run. Retry reproduces the entire forecast sequence and travel timings.

Crew work progresses together. Every accepted order advances one simulation tick, as does waiting. In a live browser a tick also passes after seven seconds of inactivity once the first move is made. Pause and the deterministic fast mode stop that browser timer. The result follows the same integer flow check in both runtimes.

The build uses independently sourced hydraulics and original game-scale capacities. No reference game's layout or assets are used.
