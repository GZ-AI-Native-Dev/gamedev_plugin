# Simulation sandbox

- **Core verb** Assemble a working system, run it, trace what it does and revise it against a
  contract.
- **Fantasy** Build devices at a working test range where behaving as designed is the payoff.
- **Knowledge fits** Electronics carries voltage, current, loads, power, feedback and timing through
  a documented circuit model. Physics carries constraints, conservation and stability through joints
  and loads. Chemistry carries modeled conservation, equilibrium and kinetics in sealed, inert
  virtual process modules. In the circuit variant opening one branch can stop its load while a
  separately wired parallel load keeps running.
- **Screen** Choose a bench close-up, free assembly view or node-and-object projection. Attach probes to the measured parts and show the test at the output.
- **Examples**
  - On a present-day repair bench, wire a light and use one probe to find its open circuit.
  - Build lift mechanisms for a Renaissance hill city. Load, leverage and clearance determine success across contracts.
- **First minute** Connect one load across the source, then throw the switch. A visible response and
  current trace distinguish a complete circuit from an open return.
- **Ask** Engine (circuits) · pace (pause and step) · goal (stable power delivery under a changing
  load).
- **Tension** Adding capacity uses space and cost. A simpler design may fail the visible load
  excursion or exceed a component rating.
- **Feel** Sockets show contact by shape and tone. A probe follows the signal and flags the first
  modeled fault at its component.
- **Ceremonies**
  - First live load makes the robot take its first step on camera.
  - A stress test follows the fault or stable response from source to load, with the contract seal
    landing only after the test window.
- **Playable trial — Two lights at the bench**
  - **Decision.** Wire both lights to the source within the connector budget. Choose which branch
    to isolate when one bulb cuts out. Define what the battery and the load models approximate.
  - **Evidence.** Save the initial board, open the branch and measure the output at both bulbs.
    Undo, replay the same probe and compare against a series-wired board. Show a failed test and
    a working redesign in the browser.
  - **Environment.** Expose public probe readings and legal ports. Score steady output through
    the required test window. Hold back load and fault combinations.
  - [Design evidence and paired play examples](../teardowns/system-sandbox.md)
- **Design examples**
  - Let the player connect terminals directly and probe individual junctions with live instruments.

    Reference: CRUMB Circuit Simulator’s direct wiring and live circuit probes.

  - Test the same machine both in the construction view and in operation. Show which design choice caused the operating result.

    Reference: Kerbal Space Program’s construction-to-operation feedback.

  - Accept any build that meets the contract and show the costs of alternate working machines.

    Reference: Opus Magnum’s open-ended machine contracts.
- **Traps** A solver that masks invalid states, arbitrary part exceptions or unlabelled model limits
  defeats diagnosis.
- **Edu trap** An experiment recipe with a prescribed answer becomes a lab worksheet. Allow original
  designs and let engine behavior, calibrated measurements and a load contract determine whether
  they work.
- **Scale**
  - **Vertical slice** At least 60 minutes across contracts with different operating constraints
    and failure modes. A saved bench, parts inventory and completed designs open more demanding
    contracts.
  - **Full content** Add model fidelity and instrument milestones, then 40+ components, 30+
    contracts and 20–40 hours of design challenges in the selected domain.
- **Agent challenge** System identification and iterative design. Vary load profiles, part
  tolerances and component budgets. Verify sustained test performance over a full contract. Hold
  out loads and fault combinations.
- **Later** Add additional engine families only after the first passes deterministic replay and
  visibly differentiates viable designs.
