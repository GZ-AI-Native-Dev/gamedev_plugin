# Game design document

## Pillars and camera
State how each pillar constrains a real interaction. Sketch the active frame with camera, world
actors, reachable objects, HUD and the moment when the composition changes.

## Knowledge → mechanic table
Use columns for rule ID, manipulated world object, player decision, effect of the misconception
and visible or audible evidence. Include an ablation prediction for each skill rule.

## Core loop
Describe the repeatable loop and its verbs and costs. Name the short and long feedback loops and
what makes an otherwise similar situation demand a different action.

## First minute
Walk the first screen and first purposeful action, the world's immediate answer and the next
goal. State the time and what a player can infer through play.

## Beats
Refer to `design/levels.json` and the companion docs. Describe the sequence of pressure, recovery
and combination and why each shift occurs there.

## Win, lose, and recovery
Define terminal conditions, the retry point and the world cues that make the result legible.
Include one seeded start-to-win route with action and state anchors.

## Progress heuristic
Define the normalized score used by `progress()` with worked values for one winning and one
tempting losing path. Identify what the search agent should value before a delayed payoff. Keep this heuristic and private state out of policy observations.

## Knowledge tags
Identify the action and game-state conditions for `K:follow`, `K:violate` and neutrality.
Explain the expected observed effect of each misconception.

## Scope
List what plays in this build, which choices are representative stand-ins and which releases or
milestones own the remaining commitments.

## Content and progression
Describe player and world progression together. Name the data tables and stable IDs used for
new maps, factions, encounters, equipment or equivalent content.

## Agent environment
Name the capability play develops and the longer-horizon task that exercises it. Describe the
rules-based verifier, what observations reveal, and how you check for answer leakage. Define a
task generator, difficulty controls, disjoint training and held-out splits, and a current baseline.
Name the scenarios just beyond its capability and how you will measure the gap.
Use self-play for meaningful competition and repeated policy improvement for solo play.

**Thin example:** “Click buttons, earn resources, progress to the next level.” A builder still
cannot implement the rules, moment-to-moment decisions or loss state from it.
