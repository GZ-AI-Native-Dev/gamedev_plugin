# Genre cards

Start with [the activity](../references/activity-first.md). Find who uses the knowledge, what
they do for pleasure or under pressure, and what makes them better at it. Read the matching
commercial genre card alongside `design/knowledge.json`. Specify which rule changes a repeated
decision, what the player touches, and what the camera shows when the decision works or fails.
Record the source and simulation boundaries in the knowledge map. Use knowledge ablation internally
to check whether changing a domain rule also changes how a player wins.

Size the game to the activity. Fish in one watershed can carry a complete fishing minigame. A larger
domain can carry a campaign when later regions, opponents or contracts make the player use
different parts of it. Let the player accumulate catches, allies, territory or working designs
through play. Those collections give the player a reason to try unfamiliar parts of the system.

## Domain → strongest genres

| Domain | Strongest genres | What the rules govern |
|---|---|---|
| History and civics | [4X / civilization strategy](four-x.md), [RTS](rts.md), [Turn-based tactics](turn-strategy.md), [Visual novel / narrative adventure](branching-story.md) | Institutions and technologies change each civilization's campaign. Terrain and supply shape maps, and public obligations change what characters can commit to. |
| Physical and human geography | [City builder](city-builder.md), [RTS](rts.md), [Survival / crafting](survival-crafting.md) | Terrain, climate, water, transport and land use govern settlement viability, field supply and expedition routes. |
| Economics and industrial engineering | [Tycoon / production chain](production-chain.md), [Builder / route logistics](builder-route.md), [Management sim](management-sim.md), [Auto-battler](auto-battler.md) | Rates, queues, working capital and scarcity drive output, staffing and roster investment. |
| Language, rhetoric and literature | [Story-driven RPG](story-rpg.md), [Visual novel / narrative adventure](branching-story.md) | Register, address, rhetoric and subtext change behavior and the available routes through dialogue and combat. |
| Telecommunications, electronics and computing | [Simulation sandbox](system-sandbox.md), [Puzzle](logic-puzzle.md) | Circuit laws, signal paths and timing make devices work. Logic and dependency order determine whether an arrangement can run. |
| Physics and materials science | [Simulation sandbox](system-sandbox.md), [Turn-based tactics](turn-strategy.md), [Action RPG](action-rpg.md), [Third-person action](third-person-action.md), [FPS](fps.md), [Platformer / metroidvania](platformer-metroidvania.md), [Racing](racing.md), [Sports](sports.md) | Motion, grounding, signal propagation and material response govern reach, aim feedback, recovery, grip and contact. |
| Chemistry | [Simulation sandbox](system-sandbox.md) | A bounded virtual process model makes conservation, rates and equilibria govern which designs meet the operating target. |
| Biology and ecology | [Fishing](fishing.md), [Survival / crafting](survival-crafting.md), [Tower defense](tower-defense.md) | Species, habitat, season and feeding behavior govern the catch. Resource renewal and population pressure change route and defense choices. |
| Law, journalism and historical method | [Detective / deduction](investigation.md), [Visual novel / narrative adventure](branching-story.md) | Source independence and chronology govern what can be proved, and who witnessed a commitment governs what can be enforced. |
| Mathematics and statistics | [Puzzle](logic-puzzle.md), [Roguelike / roguelite](roguelite-run.md), [Deckbuilder](card-duel.md), [Tower defense](tower-defense.md), [MOBA-style arena](moba.md) | Constraints determine solvability, conditional odds drive builds and draws, and geometry and opportunity cost determine coverage and rotations. |
| Music and acoustics | [Rhythm](timing-arcade.md) | Meter, phase, articulation and timing determine whether a part holds together with the ensemble. |

## Required fields

| Field | What to specify |
|---|---|
| **Core verb** | The repeated action that gives the game its identity. |
| **Fantasy** | The player's role and what they want to accomplish in this world. |
| **Knowledge fits** | The domains that fit, their rule families and a concrete mistake that changes play. |
| **Screen** | The edge-to-edge place, camera, inhabitants, and the world object touched for each verb. Choose on-object indicators, a compact overlay, an edge strip or context-only controls based on the decisions and the viewport. In a deckbuilder, the deck is an object and an effect acts on its world target. |
| **Examples** | Two distinct pitches showing how the same verb fits different settings, eras and scopes. Derive the new pitch from its own activity and constraints. |
| **First minute** | A purposeful world action within 30 seconds, with the first consequence visible in the scene. |
| **Ask** | Optional clarification topics and defaults to fold into the harness's single clarification round. |
| **Tension** | A decision with a real cost, and what the player can see before committing. |
| **Feel** | Immediate, local action feedback. |
| **Ceremonies** | Two or three significant outcomes with framing, motion and sound timed to the result. |
| **Playable trial** | Name one decision, the rule that changes its consequence, and the ordinary inputs and snapshots needed to replay it. Use visible outcomes and a held-out task in the same simulation. |
| **Design examples** | Describe a complete design move first. An optional reference line can name a specific system, effect or staging choice to study. |
| **Traps** | Genre-specific failure modes that undermine the core loop or make outcomes hard to read. |
| **Edu trap** | The shortcut that would turn this genre into a quiz or reader and the win-relevant mechanic that guards against it. |
| **Scale** | A production slice has at least 60 minutes of distinct content reached through ordinary play and a working loop between runs or milestones. Size the full release in maps, factions, systems, stages or hours. A narrow standalone minigame has its own scoped release target. |
| **Agent challenge** | The capability practiced across an episode, a difficulty lever, the rules that verify the result, and the scenario families held out. |
| **Later** | Production milestones that follow a playable slice, ordered by the dependency they need to prove. |

## Prove the verb, then expand across sessions

1. **Write a one-question prototype brief.** Record the player verb, a timebox (start with an hour),
   the observation to capture and an explicit `KEEP IF` and `KILL IF`. For a factory, ask
   “Can a fresh player spot the limiting station by watching the line?” Keep if the player redirects
   feed to the starved station and shipment rate rises. Kill if players need a spoken explanation
   of the queue to act. Retune if they recognize the right station but miss its overly small input socket.
2. **Greybox the smallest complete scene that answers it.** Show one safe interaction, repeat it
   under pressure and combine it with a familiar constraint. Check the critical route from start
   to finish and every one-way gate at the real controller's scale. Script start, action, result
   and retry. Use debug readouts to measure the decision and keep them outside the player surface.
3. **Make the call from an uncoached play.** Apply the brief's criteria. Watch whether a fresh
   player acts on purpose within 30 seconds, reads the result and tries again on their own. RETUNE
   when a specific parameter explains the miss, then run the same test. Record the observed action,
   result and decision.
4. **Build one end-to-end vertical slice.** Include a real win and loss, a representative
   knowledge decision, repeatable play, representative art and sound, and a staged climax.
   Give routine actions small local cues. Reserve the largest changes in framing and sound for
   the ceremonies and keep the result readable with muted audio and reduced motion.
   Use distinct routes, opponents or objectives to fill the hour and show how outcomes change
   the player's next run or milestone. [Slice evidence](../../ga-production/templates/production.md#vertical-slice)
5. **Budget content milestones by the production risk they retire.** Prove a second map, faction
   or quest whose rule mix changes the optimal play. Then expand the roster and campaign in
   batches, with play, replay and relevant harness checks at each milestone. Carry forward the
   implemented systems, versioned content, save state and remaining playtest findings so the next
   session can resume from a working build.

## Make the same game an agent environment

Use the card's challenge to pick a task family whose outcome the game rules can verify. Give the
agent the observations and actions available to its seat. Keep winning sequences, hidden opponent
state and verifier internals out of task descriptions and observations. Test on held-out scenario
families as well as fresh seeds, and tune difficulty from measured success so the next tasks sit
just beyond the current policy. Include an episode long enough for early decisions to affect later
outcomes. Compare policy iterations on held-out tasks, with self-play and past opponents where
there are opposing seats. Human players encounter those same rules, characters and consequences.
