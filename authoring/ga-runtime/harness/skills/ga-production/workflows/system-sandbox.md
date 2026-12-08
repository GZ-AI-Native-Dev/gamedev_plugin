# Simulation sandbox

Build a workbench around real objects and repeatable trials. Let the player change a
parameter, launch or probe, then see the consequence in the system. In a circuit sandbox,
components, connections, meters and load changes carry the interaction.

In `design/sandbox.md`, **Model and boundaries** states units, state and intentional
approximations. **Experiment design** defines the stable seed, controls and observables.
**Tipping points** explains thresholds and what changes before and after crossing.
“A realistic sim with sliders” is too thin.

Write `design/parameters.json` with bounded values. Capture tests on both sides of each
investigated threshold in `design/tipping-points.json`, with a single changed parameter
and reproducible seed. Author `game/data/components.json` with existing model IDs, ports and
parameter IDs, then `game/data/experiments.json` with a seeded setup and goal for every beat.
Add a challenge with a new arrangement of the same components and replay both old and new
experiments from reset. Verify extreme settings and disconnected ports before expanding the kit.

## Content increments

Use the content pack for model parts, unit-bearing parameters, supported assemblies and contract
goals and budgets. Apply the [JSON Schema](../content/system-sandbox.schema.json) and reference
checks with the [Node authoring command](../content/README.md) before replaying the milestone.
