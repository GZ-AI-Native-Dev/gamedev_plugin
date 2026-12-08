# City builder

Begin with geography and utility constraints that make two sites meaningfully different.
Build a small settlement from bare terrain through growth, service overload and recovery.
Design district characters, traffic or street activity that makes each state visible.

Write `design/city.md`. **Land and zoning** ties land, height, water and routes to placement.
**Service networks** identifies delivery capacity, coverage and the unit on each budget line.
**Growth and failure** traces a neighbourhood from siting to stress, the readable symptom and
a recovery the player can perform. **City stress cases** declares seeded comparisons and
measures unserved demand. “Build houses to level up the city” is too thin.

Author districts and services in `game/data/`. Record `growth`, `outage` and `recovery`
in `design/city-runs.json` from the built simulation. Use the same map seed for a healthy
and a flawed policy, then restore service through the real layout. Reuse the layout and
service rules in later region packs and check stored city IDs still load.

## Content increments

Use the content pack for map tile coordinates, buildable zones, services, hazards and the policies
that respond to them. Apply the [JSON Schema](../content/city-builder.schema.json) and reference
checks with the [Node authoring command](../content/README.md) before replaying the milestone.
