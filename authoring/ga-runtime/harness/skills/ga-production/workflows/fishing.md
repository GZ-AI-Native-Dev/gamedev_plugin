# Fishing

Start at the water with a target the player can observe. Run cast, wait, strike and reel through
landed fish, missed bite or broken line. Changes in depth, season, habitat and bait change which
fish approach and how they fight. Use ripples, line tension and silhouettes to signal the result.

Write `design/fishing.md`. **Water and fish behaviour** ties species to habitats, seasons, depth
and approach cues. **Tackle and timing** explains what the player chooses, the comparable
conditions for different choices and how strike or drag timing affects the catch. **Catch and
collection** describes the staged reveal, the record it adds to the collection, and what makes
the next trip worth taking. A reskinned timing bar with randomly assigned fish is too thin.

Author `game/data/species.json`, `waters.json` and `bait.json`. Reuse the same seed and spot for
a matched and mismatched setup, and capture bite and catch results in `design/catch-cases.json`.
Replay a landed fish, a missed bite and a line break. A standalone minigame can use one pond with
several spots. For a career slice, time reachable trips across waters, seasons and tackle that
change decisions. Show a catch opening a trip with new conditions. Exclude repeated casts whose
only purpose is to fill a quota or run down a timer.
