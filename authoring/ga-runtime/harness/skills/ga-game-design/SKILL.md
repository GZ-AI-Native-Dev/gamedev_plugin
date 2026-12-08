---
name: ga-game-design
description: Choose a genre and design a Game-Anything loop whose outcomes follow real domain rules. Use for the concept, first minute, playable decisions, difficulty and endings. Use ga-domain to source the rules. Not for sourcing the rules themselves or for art direction.
---

# Game design

Inputs: `brief.md`, `requirements.json`, `design/knowledge.json`.
Outputs: `design/concept.md`, `design/design.md`.

## Concept (stage 4)

Start from the activity. In a fishing game, anglers pick water, depth and tackle, read the
bite and land the catch. Species, habitat, season and behaviour change what lands. The
collection gives players a reason to fish new waters. For a larger release, use
[ga-domain](../ga-domain/SKILL.md) to choose situations and rule families that add decisions.
Use the setting agreed in the brief. For a house release follow the [catalogue profile](../../README.md#catalogue-profile).
Run the seven-step [activity-first derivation](references/activity-first.md) and write
the practitioner, verb, stakes, rules, genre, collection and scale in `concept.md`.
Then run the [hook method](references/hooks.md): friction list, ban the five obvious concepts,
at least 22 hooks through 11 lenses, a four-line card each, and the eight tests. Only hooks that
score 10 of 16 go on to the vetoes below; every concept must be fun to watch as well as to play.

Read the genre cards in `genres/` whose "Knowledge fits" match the rule shapes in the knowledge
map. Write two or three concepts, one paragraph each: the player's role, the core verb, what is
at stake, and how the main skill rule decides wins and losses. Then veto any concept that fails:

1. **Ablation** – swap the domain rules for arbitrary ones: if play would feel the same, veto.
2. **Outside the loop** – the knowledge appears only in text, questions or rewards: veto.
3. **Number go up** – progress is only scrolling text or growing counters: veto.
4. **The person's words** – the concept contradicts a `user` requirement: veto.
5. **Reader** – the player would mostly read text, pick from cards or click a list of buttons on
   a panel: veto. Show a place with inhabitants, objects the player can act on and staged results.

Each concept names the location, era, player verb and camera. Describe who or what moves on
screen, the targets of the player's actions, and the payoff the game should stage. Sketch two
different ways to frame the same decision. For example, a tactics board can show threats from
above, while a close inspection view can place the evidence and the disputed event in one shot.
Choose controls and a HUD that leave the action readable at the target play size. The card
examples show possible premises. Derive a fresh premise and give it a plain working title. Record the five catalogue IDs when preparing a portfolio submission.

Pick one and say why in `concept.md`. If the requested genre fails the veto, describe the
specific loop failure and offer the closest passing concept. From the matching [genre teardown](teardowns/),
pick one playable reference with a comparable core decision and payoff. In published `concept.md`
and `brief.md`, record its genre, mechanism, teardown path and comparison segment. Keep the
playable source and version in private working notes. Carry the reference into [play-first acceptance](../game-anything/references/acceptance.md).
Match the chosen genre card to
the [workflow ID](../ga-production/workflows/README.md#genre-card-routing), then pass the
concept and workflow to [production](../ga-production/SKILL.md).

## Design (stage 5)

`design.md` holds, in this order:

**Knowledge → mechanic table.** One row per skill rule:
`rule | the world object the player manipulates | the decision it creates | what the misconception does in play | the feedback that shows why`.
Name an object in the scene such as a cart, valve or courtier. In a card battler, give the
card a target in the world and stage its effect there. Name feedback the player can see or
hear in the world, such as a queue forming, a wall cracking or a customer leaving.

**Core loop** in one line: observe → decide → act → the world answers → read the result.
The loop should present consequential choices, whether they resolve per turn, per event or continuously.

**Opening.** What the player sees first, the one thing they can do, and how they learn it
by doing. They act on purpose within 30 seconds, with at most two controls introduced.
During the first minute, a new player should have met a meaningful decision, received a clear
response and seen what is at stake. Observe the normal opening before giving help.

**Beats.** Follow the rule dependencies. Give the player a safe first encounter, repeat under
pressure, stage a costly temptation and combine familiar rules. Introduce one new idea per
beat where possible and respect the two-concept ceiling.
Plan beats, difficulty, pacing and balance and write `design/levels.json` with `ga-level-design`.

**The hook (上头).** Aim for a game people want to replay. Teach the controls in the scene and let
the world's response reveal how the rules work (润物细无声). Design three nested loops and write each in
one line with its time scale:
- **Moment loop (seconds)**: act → instant, juicy answer in the world (ga-ux-flow feel tiers).
- **Run loop (minutes)**: a run, a day, a match or a level with rising stakes, a near miss that
  shows how close the player was, and a result screen staged as a ceremony.
- **Meta loop (hours)**: what persists and grows across runs (collection log, tech tree, city,
  roster, rank) and the next goal visible before the current one ends ("one more run").
Add variety the player can read (new situations, rare finds, rivals), choices that create
stories, and a reason to replay with a different strategy. The knowledge rides on all three:
it is what makes the moment land, the run succeed and the collection grow. The blind playtest
asks whether the player wanted another run; "no" is a P1.

**Rule granularity (the action grammar).** Express play as a small set of general verbs (often
move, speak/signal, interact, plus the genre's own: build, trade, aim…) acting on objects that
carry attributes, and let rules combine them, instead of one bespoke button per situation. Fine,
robust rules are what let strategies emerge, let agents find play humans did not script, and make
the same grammar the environment's action space for humans and agents alike. Systems depth comes
before visual polish: a beautiful world on thin rules is not immersive.
Give actions that share a verb the same explicit `type` in `legalActions()` and keep their
IDs stable per target. For example, two circuits can use `probe-input` and
`probe-output` with type `probe`.

**Win, lose, and recovery.** Losing must be possible through the misconceptions, legible
(the player can say why), and cheap enough to retry. Winning should take many decisions.

**Progress heuristic.** Define `progress(S)` in 0..1 as how close a careful player is to winning
(not just score). The search agent in `npx ga verify` uses it; a poor heuristic makes a winnable game
look unwinnable.

**Knowledge tags.** For each action, when it is `K:follow` and when `K:violate`. Tag the action
that acts out the misconception at the moment it would.

**Agent environment.** Name the capability, the longer-horizon task that exercises it and
the baseline to beat. Define the rules-based verifier, observations and legal actions, the
difficulty controls and the train/held-out split. Use the shared rules and test for leakage.
Follow [ga-environment](../ga-environment/SKILL.md).

**Scope.** List what is in this build, what is a thin stand-in, what is later. Cut features,
never the gates.

**Visible response.** For each verb from [activity first](references/activity-first.md),
name the acting role, the target, the first visible response and the state it exposes. A rival
can change posture, a crew can move a load, or a system can show a physical state change. Plan
idle, action and recovery for the chosen cast. Select speech, gesture and instrument feedback
where each helps the player read the decision.

## Feel rules that apply to every genre

- Every action answers within a fraction of a second: motion, sound, a number that moves.
- The cause of every loss is visible on screen at the moment it happens.
- Show consequences in the world first, numbers second, words last.
- Randomness creates situations; it should not decide outcomes the player could not influence.
- Each beat leaves the player with one clear next goal on screen.
