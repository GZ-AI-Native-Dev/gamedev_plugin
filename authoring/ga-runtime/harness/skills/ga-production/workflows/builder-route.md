# Builder and route logistics

Choose a placement or connector verb with a world preview. Expose the resource flowing through
it and how rerouting changes congestion, demand fulfilment or safety.

In `design/routing.md`, **Placement and flow** gives rules and units. **Bottlenecks and
alternatives** describes a short route and a robust detour, their constraints and costs.
**Route checks** identifies reproducible seeds and measured throughput. “Connect the points
for higher score” with unnamed flow is too thin.

Author nominal and detour runs in `design/route-cases.json`. Run the same load from the same
source to sink along both paths, observe blockages on the map, and measure recovery when
a segment closes. Add resource and map packs as data.
