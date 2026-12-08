---
name: ga-npc-behavior
description: Design and implement deterministic opponents, allies and autonomous characters in Game-Anything. Use for decision states, public perception, readable intent, navigation and fair difficulty. Not for dialogue writing or training the agent that plays the game.
---

# NPCs and opponents

Choose a character who can change one playable decision. In a workshop scheduling game, a rival calls
for a free press, walks over and commits to a job. The player sees the call and can take a different
press, race for this one under the same booking rules, or help finish the job faster. Give the character
an observable purpose, a commitment and a recovery when blocked. Use [narrative](../ga-narrative/SKILL.md)
for voice and scene writing and [environment](../ga-environment/SKILL.md) for arena policies.

## 1. Prototype the decision with one character

Record what this character can sense, remember, attempt and announce. Competitors with the same role
use the same information boundary and legal moves as the player. Write intentional asymmetries in the
design and give the player a cue. A patroller may know their own route. A rival choosing from a face-up
queue can use that queue and its own order. Keep the next unrevealed order outside its input. Give memory
an expiry in turns or ticks. Record its last known location when a target leaves sight.

| State | Entry condition | Visible cue | Exit and fallback |
| --- | --- | --- | --- |
| Looking | Free to work | Looks from empty bench to queue | Candidate station found → Calling |
| Calling | Station reachable and job still useful | Raises ticket toward chosen station | After one turn → Commit if available, otherwise Looking |
| Committed | Claim accepted by shared rules | Walks to station with ticket visible | Arrival → Work, two blocked turns → release and replan |
| Working | At station with an active claim | Operates the press | Shared rules settle work → Looking |

Start with 3–5 states and a single interruption. Give each state an exit, including lost target, empty
route and invalidated action. Use an ordered priority list when one intent always wins. Use a scored
choice when several valid actions trade off. Log component scores and use a stable ID on ties. Start
with a minimum commitment of two decisions for nonurgent goals if scores flicker on successive ticks.
Make changes of mind visible. For crowded paths, test one choke point with two characters arriving on
the same tick. Define yielding, who holds a reservation and when it expires.

Route along the level's legal connections using the same clearance and one-way conditions as movement.
Breadth-first search works for equal-cost steps. Use a cost-aware search when terrain or crowding
changes travel cost. Invalidate a route on a closed edge, a moved destination or a blocking timeout.
Keep the current intent through a brief detour and release it if the destination stays unreachable.
Include a closed route that is still geometrically close to the goal in the regression.

## 2. Put the behavior in the right clock

Store intent that can affect play, memory, commitments and timers in shared state. On a turn or due
tick, derive the character's input, choose from valid candidates, and resolve the move in shared rules.
When actors decide together, read the same pre-step state and apply a deterministic resolution rule.
Use stable actor ordering for any iteration that affects outcomes. Any intentional randomness uses the
rules RNG with a recorded draw order. Keep pose, glance interpolation, audio and captions downstream
of rule events so they also agree after replay. Clear queued view effects on reset or restore.

Tune a ladder with reaction cadence, imperfect but plausible memory, planning depth or a different
strategy mix. For a 30 Hz prototype, try 12, 9 and 6 ticks of visible preparation (400, 300 and 200 ms)
against the same approach. Check whether a human can still read the hardest cue. These values are
starting points. Respect the domain and give every consequential move a readable counter or an
opportunity to plan around it.

## Checks

```sh
ga validate "$game" --only env,determinism
ga validate "$game" --only life
ga arena "$game" --split heldout --n 64 --policies informed,random
```

Set `game` to the package directory. Use `life` where the game has a staged cast and a life witness.
It samples visible reactions and exchanges. The arena measures the playable rivalry only when its
scenario and policies actually exercise that rivalry. Use the declared rival scenario if needed.

- Save three traces for ordinary action, contradicted intent and a blocked path. For each, record tick,
  visible inputs, previous and next intent, chosen action and outcome.
- Vary hidden facts while preserving the NPC's inputs and RNG state. Its next choice should stay the
  same. Also use the environment's `counterfactual` to check what player and agent seats can infer
  through observations and legal masks. These checks address different observers.
- Save just before a commitment, replay after restore and compare the following move and state.
- In normal-speed play, ask a new observer what the character will do next. Keep a clip of the cue,
  result and recovery for the visual reviewer.
