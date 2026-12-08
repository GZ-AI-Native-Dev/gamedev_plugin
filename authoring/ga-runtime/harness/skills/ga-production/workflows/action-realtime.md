# Real-time action, FPS and MOBA

Prototype the control loop in one arena and tune input, motion and feedback on-device
before multiplying modes or characters. For FPS, test movement, view, engagement spacing and
clear encounter telegraphs. For MOBA, design contested lanes, objective turns, distinct role
priorities and a readable retreat path. A local deterministic match is enough to test a slice
unless the contract calls for network play.

For a racing or sports game, use the same evidence to test continuous movement, contact or
grip, and the effect of control effort on the result. Use a representative sector or match
scenario as the encounter. For an RTS, use a squad-scale encounter to measure command timing,
unit counters, response under resource pressure and the cost of a delayed order.

In `design/action.md`, **Input and movement** gives input map, fixed tick and cancellation.
**Encounter and counterplay** gives contrasting role decisions and response windows.
**Camera and readability** covers occlusion, silhouette, aim/target cue and critical warnings.
**Feel probes** gives sequences to measure input response, contact and comeback indicators.
“Fast and juicy” is too thin.

Store encounters or role matchups in `game/data/matchups.json`. Capture target and observed
times in `design/feel-tuning.json` from real inputs under normal and reduced motion.
Play the same seeded encounter with each role, including a missed action and a response to a
telegraph. If multiplayer ships, exercise latency and rejoin on the target transport before release.
