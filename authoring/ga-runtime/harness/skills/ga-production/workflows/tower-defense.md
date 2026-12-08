# Tower defense

Start with a spatial choice on a lane map, threat telegraphs and real costs. Show the enemy
flow in the scene and stage leak or wave-clear feedback at the defended landmark.

In `design/defense.md`, **Lane and placement** specifies the map, build nodes, ranges and
sight limits. **Waves and telegraphs** gives escalation, leads and spawn spacing.
**Counter matrix** links tower roles to threats. **Economy and recovery** prices purchases,
sinks, and recovery after a leak. A rising count and rows called wave one and wave two are
too thin.

Store tower and wave data in `game/data/towers.json` and `waves.json`. Play each wave's
intended counter and a plausible weak placement, verify regular and reduced-motion tells,
and compare equal-budget layouts. Change one encounter parameter at a time before baking
wave packs. Recheck an earlier lane after adding new content.
