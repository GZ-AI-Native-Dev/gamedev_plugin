# Platformer / metroidvania

- **Core verb** Run, jump and use movement abilities to reach new terrain and reopen old routes.
- **Fantasy** Master movement through terrain that makes new routes possible.
- **Knowledge fits** Mechanics and geometry determine reach, airtime, changing surfaces and
  physically accessible space. Maintaining horizontal speed can cross a long gap but overshoot a
  narrow ledge. Graph structure drives persistent shortcuts and return routes.
- **Screen** Choose side-scrolling, single-screen rooms or a follow camera. Frame the next landing before commitment.
- **Examples**
  - A 1920s stagehand climbs counterweight ropes to reset a theatre backdrop in one vertical room.
  - An alien climber crosses linked canyons using wall grip, glide and return shortcuts across several regions.
- **First minute** Cross one small gap above a safe lower path within 30 seconds. A route sign and
  visible tall ledge suggest the later move that will reach it.
- **Ask** Structure (connected rooms) · fall (fast checkpoint retry) · first unlock (wall grip).
- **Tension** A fast jump reaches the far lip but risks losing a safe landing. The lower recovery
  route costs time and reveals a shortcut anchor.
- **Feel** Launch, grab and landing have separate silhouettes and materials. Show the destination
  before a jump and keep the camera steady through it.
- **Ceremonies**
  - The new grip tool locks onto the courier's gloves, followed immediately by its first climb in
    the same frame.
  - A switch opens a long-seen shortcut as the camera pans across both connected floors.
- **Playable trial — Glassworks inspection**
  - **Decision.** Choose how to cross a catwalk and revisit an upper duct after acquiring a heat shield. Hot surfaces and unstable planks change the safe route.
  - **Evidence.** Keep the jump and landing commands fixed and replace a firm landing with a moving one. At the first obvious heat barrier, show why the later shield matters. Include the first meaningful choice and finish through a result and retry with ordinary controls.
  - **Environment.** Capture reachable landings and collected inspection marks. Verify routes on held-out layouts without giving the policy the route. Compare informed and baseline runs with matching seeds.
  - 案例、领域落地和试玩评审见[类型拆解](../teardowns/platformer-metroidvania.md)。
- **Design examples**
  - Give the player a safe first jump, then combine it with a harder crossing. Retry from the room entrance immediately.

    Reference: Celeste’s fast room retries and staged jumps.

  - Let a new movement ability reopen a shortcut the player saw earlier.

    Reference: Hollow Knight’s traversal abilities and reopened shortcuts.
- **Traps** Checkpoint geometry that invalidates the planned jump and a required ability behind its
  own lock.
- **Edu trap** Word problems that open doors turn traversal into a hallway. Make the move's physical
  reach and timing determine which routes can be taken.
- **Scale**
  - **Vertical slice** At least 60 minutes across linked room sets with distinct traversal
    pressures, two ability gates, shortcuts and a finale. Each acquired move opens a route with
    fresh platforming decisions.
  - **Full content** Expand the measured room graph to 5–7 regions, 60+ rooms and a 12–20 hour
    critical path with optional challenges.
- **Agent challenge** Movement planning and route memory. Vary transfer timing and the order in
  which paths become usable. Verify that the courier reaches the exit through the required
  gates. Hold out room graphs and moving-platform patterns.
- **Later** Add chained movement gates after measuring actual jump and grab distances and verifying
  every one-way return.
