# Timing arcade

Prototype one periodic verb before scaling patterns. Give the player timing cues in
the world and visible differences for early, on-time and late actions.

In `design/timing.md`, **Input and clock** describes the clock, pause and error handling.
**Timing and pressure** names the patterns and how they intensify. **Feel probes** gives actual
press times, response windows, local feedback and a reduced-motion check.
“A rhythm game with combos” is too thin.

Fill `design/feel-tuning.json` for the common, denied, and decisive actions. Play against
fixed inputs just on either side of the scoring boundaries. Check that pause and fast mode
do not move the model's judgement clock. Add new timing patterns as data.
