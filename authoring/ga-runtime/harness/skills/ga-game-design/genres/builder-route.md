# Builder / route logistics

- **Core verb** Place, connect and reroute a network through terrain and constrained junctions.
- **Fantasy** Get a freight crew, relief convoy or expedition through a shifting map on time.
- **Knowledge fits** Grade, capacity, travel times, operating windows and handling requirements
  govern which links can serve a route. A cheap shortcut can fail when demand spikes or a
  cold-chain handoff slips.
- **Screen** Pan across a junction network or follow loads at road level. Show capacity and queues at actual transfers.
- **Examples**
  - Route medieval mail carts around a market street in one town.
  - Build a 1980s intercity sleeper network over a season. Track occupancy, maintenance and connection windows.
- **First minute** Connect a staffed transfer point to one destination and see the first load
  make the handoff. A second route exposes the trade-off between distance and capacity.
- **Tension** Share equipment across compatible routes, reserve scarce slots and keep a detour
  available when bridges, locks or weather close a link.
- **Feel** Preview the grade, capacity and ETA before placing a connection. Dispatch produces
  immediate movement. A missed handoff stalls locally and leaves a readable recovery option.
- **Ceremonies** Show the loaded train leaving, the last rescue crew reaching shelter or the
  first complete supply route lighting up from origin to destination.
- **Playable trial — Milk before the market opens**
  - **Decision.** Send today's milk through the short road with one cold-storage bay or the
    longer road that has two. Confirm when a load loses its temperature margin while waiting.
  - **Evidence.** Replay both routes at the same seed with one cart and then a queue of three.
    Show the wait at the transfer, the temperature at arrival and which contract pays. Reopen
    a route after a missed delivery and finish from ordinary controls.
  - **Environment.** Give the policy the public schedule, current loads and legal dispatch
    slots. Hold out hub layouts and arrival schedules. Verify delivery condition and time
    in the same state machine that settles the browser trip.
  - [Design evidence and paired play examples](../teardowns/builder-route.md)
- **Scale**
  - **Vertical slice** At least 60 minutes across shifts with distinct terrain, freight mixes and
    deadline conflicts. Contracts and persistent hubs change the routes available next.
  - **Full content** Expand into a network of hubs, seasonal disruptions and competing operators
    after the core network is fun to operate.
- **Agent challenge** Long-horizon routing and placement under capacity constraints. Vary origin,
  terrain, disruptions and deadlines. Verify delivery condition, lateness and throughput on
  held-out layouts and demand profiles.

Use the [city builder](city-builder.md) card when the activity is growing districts and maintaining
services for residents. Use the [production chain](production-chain.md) card when staged
transformation and throughput matter more than the placement and routing decisions.
