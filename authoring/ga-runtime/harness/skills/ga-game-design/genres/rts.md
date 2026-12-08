# Real-time strategy (RTS)

- **Core verb** Dispatch workers, build supply, scout and issue simultaneous field orders.
- **Fantasy** Keep a mobile expedition supplied long enough to capture a contested field station.
- **Knowledge fits** Operations research and geography power gathering, travel and tempo. Shorter
  worker cycles increase deployable capacity. A bigger force can arrive late if its staging and
  replenishment cycle is longer than the opponent's.
- **Screen** Use a scrolling field or fixed arena. Show paths and interrupted orders on the map with the unit that received them.
- **Examples**
  - A 1700s expedition gathers timber for one hill station before a rival closes the approaches.
  - Guide settlers across a science-fiction frontier. Competing supply networks and simultaneous objectives span several maps.
- **First minute** Order one worker to a visible seam, then send the scout to the flagged ridge.
  Both act while the rival starts crossing.
- **Ask** Economy (one resource and workshop) · opponent (signaled AI waves) · objective (hold a
  field station).
- **Tension** Dispatch workers to a dense remote deposit or take the nearby thin seam and reinforce
  sooner. Scouting shows which opening the rival might contest.
- **Feel** An order draws its route and gives one short acknowledgement. Longer paths show where the
  unit is trying to go when blocked.
- **Ceremonies**
  - An approaching wave is revealed in silhouette on the ridge, with a horn before it arrives.
  - The captured station sends a visible signal to the workshop and crews answer in chorus.
- **Playable trial — Orchard frost response**
  - **Decision.** Order scarce crews to shield saplings or open warm-air paths. Night winds and travel times determine which rows stay above the damage limit.
  - **Evidence.** Reverse wind for the same orchard and replay one set of timed orders. Mark which tree rows now need crews first. Include the first meaningful choice and finish through a result and retry with ordinary controls.
  - **Environment.** Provide crew assignments, public forecasts and measured temperatures. Score surviving trees on new wind and terrain pairs. Compare informed and baseline runs with matching seeds.
  - [类型拆解与切片对照](../teardowns/rts.md)
- **Design examples**
  - Begin with assigning workers, let the economy settle, then apply the first pressure.

    Reference: Age of Empires II: Definitive Edition’s worker-to-economy opening cadence.

  - Make new territory affect the supplies available before a resource-scarce season.

    Reference: Northgard: Definitive Edition’s seasonal pressure on territory.
- **Traps** Autonomous retargeting and unseen casualties make a strong economic decision feel
  arbitrary.
- **Edu trap** A resource-allocation quiz between fights strips out real-time opportunity cost. Make
  travel, stock and order timing jointly determine whether the force can arrive and hold.
- **Scale**
  - **Vertical slice** At least 60 minutes across scenarios with different terrain, faction
    economies and objective races. Campaign results carry a roster choice into the next
    operation.
  - **Full content** Add adaptive rivals, then 4–6 factions, 12+ skirmish maps and 15–25 hours of
    campaign missions.
- **Agent challenge** Concurrent resource allocation under fog of war. Vary harvest access,
  simultaneous fronts and rival policies. Verify objective control at the deadline. Hold out
  maps and opponents, with past policies available for self-play.
- **Later** Add fog and adaptive base building after order handling and simultaneous economy hold
  under load.
