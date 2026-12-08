# MOBA-style arena

- **Core verb** Farm a lane, position and cast, coordinate a push, and convert an opening into an
  objective.
- **Fantasy** Captain a runner whose team can turn one favorable wave into a breach of a rival
  relay.
- **Knowledge fits** Game theory, networks and operations research drive lane pressure, rotation
  cost and team role complementarity. Leaving a stacked wave to join a short fight can concede more
  territory than the fight gains. Collision geometry and timing determine what each ability can
  protect or reach.
- **Screen** Use lane tracking or a zoomable field view. Put commitments and timers near the units and contested sites.
- **Examples**
  - Play a five-minute 1980s robot-club match on two school-court lanes. Passing a battery to a teammate exposes your lane.
  - Compete across fantasy tournament maps with gates and neutral goals. Travel time changes when the team can rotate.
- **First minute** Move behind the first allied wave, finish one exposed training construct and land
  one short-range cast on a contested ground mark. Allied couriers advance visibly.
- **Ask** Map (one lane with a side route) · teams (one player plus bots) · victory (destroy the
  rival relay).
- **Tension** Rotate through a visible shortcut for a brief advantage or stay to protect a wave with
  a favorable arrival time. Opponents can read the same lane pressure.
- **Feel** Ability footprints anchor to terrain and snap away on commitment. Bot teammates answer an
  objective ping with immediate route lines and a short call.
- **Ceremonies**
  - The first relay breach opens the sightline as allied couriers surge through and a signal rings
    across the map.
  - Final capture centers the relay as its color and pulse change in sequence.
- **Playable trial — Pressure district**
  - **Decision.** Steer a maintenance team between branches of a pipe network. Repairing a control valve shifts available pressure to a distant branch and changes where demand can be served.
  - **Evidence.** Keep the starting teams fixed and move the peak demand. The useful first assignment should change and the pressure response should appear at its outlet. Include the first meaningful choice and finish through a result and retry with ordinary controls.
  - **Environment.** Expose public pressure and team locations. Verify coverage under held-out demand schedules, with the same team controls in the browser. Compare informed and baseline runs with matching seeds.
  - 案例、领域落地和试玩评审见[类型拆解](../teardowns/moba.md)。
- **Design examples**
  - Show the next wave, role coverage and cooldown windows before players commit to an objective.

    Reference: Dota 2’s wave and cooldown timing.

  - Give aimed abilities paths shaped by lane geometry and player position.

    Reference: SMITE’s aimed abilities and lane geometry.
- **Traps** Bots chasing every visible opponent and unreliable ability footprints turn macro
  decisions into noise.
- **Edu trap** An economics prompt before a lane unlock makes the map incidental. A rotation and a
  push must win or lose through tempo, matchup and positioning.
- **Scale**
  - **Vertical slice** At least 60 minutes across short matches with distinct lane pressures,
    hero roles, objective timings and team compositions. A league rotation unlocks matchups and
    invites another role.
  - **Full content** Add objectives and a second competitive layout, then 3+ maps or modes, 18+
    heroes and 30–60 hours of mastery and matchup play.
- **Agent challenge** Team coordination and timing across lanes. Vary wave timings, role
  matchups and opposing policies. Verify relay control at match end. Hold out maps and
  opponents, with past policies available for self-play.
- **Later** Add online matches only after the single-player match proves lane pressure, role
  readability and a fair loss.
