# Design review, anti-patterns, playtest observation

## 1. Lead level designer's review questions

Ask these of the plan, then of the build. Each needs an answer that points to something: a
beat id, a number, a screenshot, a log line.

**Structure**
1. What is the one thing the player learns in each beat, and where is it first *done*, not
   read?
2. Show the skill chain. Which atom does each beat's new concept add, and what does it depend
   on?
3. Where is each misconception first available, what does trying it cost there, and what does
   the player see?
4. Which beat is the first real test of each rule? Is it at least one beat after the rule was
   taught?
5. Where do two rules first pull in opposite directions (the twist)?
6. Which beats could be cut without losing a rule? Cut them, or justify them.

**Difficulty**
7. What is the knob for each rise? Is it a knowledge knob or a load knob?
8. Where are the drops, and does each new concept arrive on easy material?
9. Which beat do you expect to be the hardest for a first-time player? Does the measurement
   agree? If not, which is wrong, the plan or the game?
10. What does failure cost in each beat, and how often do you expect it?
11. Can the player always say why they lost? Show the loss screen for each lose condition.

**Pacing**
12. Draw the intensity curve. Where are the rests? How long is the longest stretch without one?
13. What happens in the first 30 s, the first minute and the first five minutes?
14. Is there one goal on screen in every beat, and can the player tell whether they are meeting
    it?
15. How long does the session run for a first-time player against the plan?

**Space** (if any)
16. Where is the landmark in each area? Is the goal visible at the start of each beat?
17. What opens each gate, and how does the player know?

## 2. Systems / economy designer's review questions

1. Show the resource flow table: sources, sinks and converters, with rates early, mid and late.
2. Which feedback loops exist? Which one snowballs, and what brakes it?
3. Where does each misconception sit on the cost curve, naive and true?
4. What is the best single-action-type policy's win rate? What does the informed agent lose
   when each core action type is forbidden?
5. How far is depth-1 greedy play below informed play? If close, where is the delayed
   consequence?
6. Which random draws happen after a decision? Why can they not happen before it?
7. On the seeds where the informed agent loses, what killed it? Was it a decision or a draw?
8. What is the informed agent's win margin, and how early is the result predictable?
9. Is there any resource that stops binding by mid-game?

## 3. Anti-patterns

| Anti-pattern | Symptom | Fix |
|--------------|---------|-----|
| **Fake difficulty** | the beat is hard because of speed, hidden info or tiny targets, not the rule | move the challenge into a knowledge knob; ablation test: remove the rule and see if it is still hard |
| **The wall** | a jump of ≥ 2 bands that also introduces a new concept; playtest quits cluster at one beat | split it: teach the concept on easy material first |
| **Concept stacking** | 3+ new things in one beat; players miss one of them | one new concept per beat; spread across beats |
| **Teaching under pressure** | the first encounter with a rule is in a test or during a run | add a teach beat with the misconception cheap to try |
| **Tutorial text dump** | instructions before the first action; modal pop-ups explaining rules | the first action within 30 s; the world shows the rule |
| **Flat curve** | every beat at 3; no tension rises or drops | sawtooth with rests and one climax |
| **Endless ramp** | difficulty rises every beat; late-game fatigue and quits | drops with each new concept; rests after peaks |
| **Front-loaded peak** | the most intense moment is mid-game, followed by a long tail | move the peak late, or add a climax that recombines all rules |
| **Lame duck** | outcome known early; the rest is going through motions | brake positive feedback; late events that can still swing |
| **Rubber band** | losing players get rescued; good play does not matter much | remove outcome-side catch-up; keep forgiveness on the pacing side |
| **Dominant strategy** | one action type or one setting wins | add the situation that punishes it; cost curve fix |
| **Dead option** | an action nobody needs | cut it or give it a situation where it is the best reply |
| **Dice decide** | correct decisions lose to a single roll | move randomness to input; cap variance; show odds |
| **Misconception unpunished** | acting out the misconception still wins (`groundTruth` gate) | make its cost certain and visible within the beat or the next one |
| **Punitive restart** | a loss sends the player to the start; replay > play | checkpoint at beat start; cost proportional to frequency |
| **Invisible goal** | players ask "what am I supposed to do?" | one goal on screen, checkable, stated as an outcome |
| **Number-only feedback** | consequences shown only as counters | show the change in the world first |

## 4. Playtest observation protocol for difficulty

For the blind playtest (`ga-blind-playtest`) and any human session. The observer does not help,
hint or explain. The player may think aloud.

**Log per beat** (keyed by `phase()` id; the game can log it from state):

| Field | How |
|-------|-----|
| enter / exit time | when `phase()` changes |
| attempts and outcome of each | beat cleared, beat failed (and the lose reason), quit |
| time to first purposeful action in the beat | first non-idle action that changes state |
| hesitations | gaps > 10 s with no input while `playing` |
| wrong-action repeats | the same `K:violate` action taken ≥ 2 times in the beat |
| actions per minute and distinct action types used | from the action log |
| help-seeking | hint or rules screen opened, "what do I do?" said |
| failure explanation | after each loss, ask "why did that happen?" and write the answer verbatim; mark correct / partly / wrong |
| self-rated difficulty | after each beat, one question: 1 (too easy) to 5 (too hard), 3 = right |
| quotes | any remark about boredom, confusion, frustration, delight |

**Signals: too hard**
- ≥ 3 failed attempts on one beat, or time in the beat > 2× plan.
- The failure explanation is wrong or "I don't know" (that is P1 in the blind-play severity
  scale: cannot understand why it lost).
- Input turns erratic after a failure: actions per minute up, distinct types up, hesitations
  down. That is flailing, the signal Hamlet tried to detect.
- Self-rated 5, or the player quits or asks to skip.
- Rising time per attempt across retries (the player is not converging).

**Signals: too easy**
- No failures in any test, twist or climax beat.
- Decisions under 1 s each, repeatedly, in beats planned at 3 or above (autopilot).
- One action type used almost exclusively (mono play that works).
- Beat finished in < 50 % of planned minutes. Self-rated 1. Remarks of boredom.
- The player cannot say what the rule is but wins anyway (the knowledge is not deciding).

**Signals: just right**
- Failures cluster in test, twist and climax beats, with correct explanations, and the next
  attempt succeeds.
- The player talks about the rule ("I kept too little in the vault") rather than the interface.
- Self-ratings of 3–4 in tests and climax, 2–3 elsewhere.

**After the session:** plot planned vs. observed difficulty (self-rating and attempts) per beat
next to the agent measurements. Disagreements among the three sources are the agenda for the
repair round. Route each to its owner per the harness: plan problems to this skill, rule
problems to `ga-domain`, feedback and readability to `ga-build` and
`ga-art-direction`. Retuning a number is not a fix for "I don't get it".
