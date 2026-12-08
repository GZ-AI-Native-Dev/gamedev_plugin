# Difficulty

## 1. Flow channel: challenge against skill

Csikszentmihalyi (*Flow*, 1990, ch. 4 "The Conditions of Flow") describes optimal experience as
a balance between the challenge of an activity and the person's skill. Too much challenge for
the skill produces anxiety, and too little produces boredom. Flow sits in a channel between the
two. Because skill grows with practice, the challenge has to grow too, or the player drifts into
boredom.

Chen (CACM 2007, "Flow in Games (and Everything Else)") brings this to games:

- The listed components of flow include a challenging activity requiring skill, clear goals,
  and direct, immediate feedback. Those three are the ones a level designer controls directly.
- Different players have different flow zones (novice vs. hardcore). A single static curve
  keeps the typical player in flow and loses both ends.
- The answer is not to pile on menus of choices. Embed the choice of challenge in the core
  activity, the way a surfer chooses which wave to ride.

What this means for us:

- The curve is planned for **the intended player** (recorded in `knowledge.json.learner`). Write their
  starting skill into the Difficulty section.
- Build **embedded difficulty choices** into beats: an optional harder customer for a bonus, a
  safe route and a fast route, a stretch goal. These widen the flow channel without a difficulty
  menu, and they are the only form of adaptation that leaves the `ga` agents' measurements
  honest (see DDA below).
- The channel has slack. Chen notes we tolerate a short lack of stimulation if more is promised.
  This is why rest beats work.

## 2. Sawtooth curves

Difficulty over time should look like a saw, not a ramp. It rises while the player practises a
set of skills, and it drops when a new skill arrives, because the new skill is taught on easy
material. Then it rises again, ending a little higher than the previous peak. Linehan et al.
(2014) found this pattern in all four puzzle games they analysed: difficulty climbs until a new
skill is introduced, then the cycle restarts with a simple puzzle.

Planning rules (ours):

- Each tooth is one rule's teach → practise → test (→ twist). Its peak is 1 band above the
  previous tooth's peak, or equal for the first two teeth.
- A drop after a peak is 1–2 bands. Never drop to 1 after the opening, because that reads as
  filler.
- A beat that introduces a new concept sits at difficulty ≤ 2, or no harder than the beat
  before it. New material is taught on easy content.
- No more than 3 rises in a row (each beat harder than the last) without a plateau or drop.
  After any peak of 4 or more, the next beat drops, unless that peak is the climax.
- The climax is the unique maximum (5, or 4 in a gentle game). The last tooth must be the
  highest.
- A jump of ≥ 2 bands between adjacent beats needs a reason in `design.md` (usually a twist that
  reuses mastered atoms). A jump that also introduces a new concept is a **wall**: split it.

## 3. Measurable difficulty

"Hard" must mean a number. These are the measures `ga` and the playtest can produce.

| Measure | Definition | Source of data |
|---------|------------|----------------|
| clear rate of beat *b* for agent *A* | P(the game is still `playing` or `won` when the phase leaves *b*, given *A* entered *b*) | agent episodes with `phase()` |
| hazard of *b* | 1 − clear rate: the share of entries that end in a loss inside *b* | same. This is what the `difficulty` gate uses for the random agent |
| restart clear rate | clear rate of *A* when started from a healthy snapshot taken at *b*'s entry (removes damage carried over from earlier beats) | snapshot / restore |
| skill-ladder rung | the weakest agent in a ladder (random → depth-1 greedy → informed with 1 rollout → informed) that clears *b* ≥ 80 % | ladder runs |
| win margin | how far past the win line the informed agent finishes (for example capital 63 vs. needed 50 = +26 %) | final state |
| decision sharpness | the gap in rollout value between the best and the median legal action at decision points in *b* | search agent internals |
| attempts per clear, time per attempt | per beat, from humans | blind playtest log |

Survival analysis is the professional framing for hazard. Isaksen, Gopstein and Nealen (FDG
2015, and their 2018 extension) estimate difficulty curves from the hazard of losing, using
simulated players. Published studies from 2018 and 2020 predict per-level pass rates with
automated play before release, using calibration against millions of human attempts. The
Game-Anything gate checks consistency between the plan and agent measurements. A blind
playtest supplies the human evidence.

Known biases of the random-agent hazard (the current gate):

1. **Delayed consequences are attributed late.** If over-lending in beat 2 sinks the bank in beat
   4, the death counts against beat 4. In a knowledge game with delayed consequences (common:
   see the "delayed consequence" rule shape), put the payoff beat right after the cause, or
   measure with the restart clear rate.
2. **Late beats are reached rarely.** Random play dies early, so later beats may have < 10
   entries and be unmeasurable. Add a noisy informed agent (informed with ε ≈ 0.3 random moves)
   that reaches every beat.
3. **Long beats look harder.** Hazard is per entry, not per minute. Compare beats of similar
   length, or report hazard per minute alongside.

**Target bands.** For the *intended player*, which we approximate with a mid-ladder agent
(informed with 1 rollout, or ε-noisy informed), and for first-time humans in the playtest:

| kind | target clear rate | why |
|------|-------------------|-----|
| teach | ≥ 95 % | failure here teaches only if it is cheap and rare |
| practise | 80–95 % | near the "85 % rule" sweet spot for learning (below) |
| test | 65–85 % | real pressure; the misconception must bite |
| twist | 60–85 % | same, plus surprise |
| rest | ≥ 95 % | release |
| climax | 50–75 % (per attempt) | highest stakes; retries expected and cheap |
| whole game, informed agent | ≥ 60 % (current `outcome` gate) | winnable by rule-following play |
| whole game, random | ≤ 5 % (current gate) | the knowledge, not luck, wins |

Two anchors behind these bands, with their limits:

- Wilson, Shenhav, Straccia and Cohen (Nature Communications 2019) derive that, for learners
  trained by gradient descent on binary classification, learning is fastest at an error rate of
  about 15.87 %, roughly 85 % accuracy. This is a model result for simple two-choice tasks,
  checked on artificial learners and against earlier animal-learning data. It is a reasonable
  anchor for practise beats, not a law for whole games.
- Lomas et al. (CHI 2017) ran three experiments with more than 20,000 sessions of an online
  educational game. When difficulty was assigned at random, the easiest versions were the
  most motivating. When players chose, moderate difficulty did best. Suspense in close games
  helped. The authors suggest that educational games aim for "easy and interesting". So do not
  push teach and practise beats harder in pursuit of flow. Put the challenge in tests and the
  climax, and make wins close rather than rare.

**Margins.** A healthy informed win is close: a median margin of roughly +10 to +40 % over the
win line (ours). A margin above +60 % means the late game is a formality (Jaffe's "lame duck"
phase, see balance). A margin under +5 % means the informed policy wins only by luck. Track
how early the outcome becomes predictable. If the final result can be read off `progress()`
in the first third of the game, the remaining two thirds have no tension.

## 4. Difficulty knobs

Name the knob for every rise in `design.md`. Prefer the knowledge knobs.

**Knowledge knobs** (difficulty comes from understanding the rule):

- temptation: how good the `K:violate` action looks in the short run (higher immediate payoff)
- consequence delay: steps between a mistake and its visible cost
- rule interaction: how many rules a decision must weigh at once
- signal clarity: how directly the clues reveal the rule-relevant property (for example
  borrower clues from obvious to subtle)
- distractors that match the misconception (red herrings)
- the margin for error around a threshold (reserve line at 20 % with ±5 tolerance, then ±1)
- the share of decisions where the rule matters, compared with neutral ones

**Load knobs** (use sparingly, never as the only source of difficulty):

- volume: customers, enemies or pieces per beat
- tempo: actions per minute required, timers
- simultaneous threats or parallel queues
- branching: legal actions per decision (keep ≤ 4 at the start, per the `onboarding` gate)
- required lookahead (steps of planning)

**Economy knobs:** starting resources, income rate, cost of mistakes, recovery tools (loans,
undo, shields), and the size of random variance.

**Forgiveness knobs** (lower the *cost* of difficulty without lowering the challenge):
checkpoints, undo, previews of an action's effect, slower tempo, partial credit.

## 5. Dynamic difficulty adjustment (DDA)

DDA changes the game in response to how the player is doing.

- *Hamlet* (Hunicke and Chapman 2004, a first-person prototype) watches inventory statistics to
  predict when a player is "flailing" and adjusts supply and demand: a health pack appears,
  enemies get weaker or less accurate. Its two example policies keep the player around a target
  health band, about 50 % in a "comfort zone" and fighting back from 15–20 % in a "discomfort
  zone". The authors warn that DDA systems "take control away from the designer and put it in
  the hands of code".
- A pacing system can estimate each player's intensity and vary the interval between
  encounters. After the buildup, hold the peak briefly, fade it and leave 30–45 seconds of
  relief. Keep scripted finales outside the adjustment.
- Offer player-selected assistance for speed, damage tolerance and stamina. Keep the
  baseline rules as the default.

Pros: wider audience, fewer quits at walls, less tuning for skill extremes. Cons: it hides the
designer's intent; it can be exploited (play badly to get help); when noticed, it devalues
success; it makes outcome measurement meaningless if it reacts to the same signal it is meant to
measure.

**Policy for Game-Anything** (the gates depend on it):

| Allowed | Not allowed |
|---------|-------------|
| player-chosen assists that are visible and recorded in state (slower tempo, previews, undo) | hidden adjustments in `test`, `twist` or `climax` beats |
| pacing-side adjustment: longer rests or fewer simultaneous threats after a loss streak, in `teach`, `practise` and `rest` beats | any adjustment that changes the outcome of a knowledge rule (the misconception must fail every time) |
| between attempts: offer an easier retry of a failed beat, recorded in state | rubber-banding that rescues a failing player |
| embedded difficulty choices (optional harder goals) | randomness from wall-clock time or anything outside seed + actions (breaks `determinism`) |

Why: an adjustment that rescues a flailing human also rescues the random agent and the
misconception agent. It raises random win rates (the `outcome` gate) and shrinks the learning
gap (the `groundTruth` gate). It is also the honest reason: if the game forgives the misconception,
it stops teaching the rule.

## 6. Failure cost proportional to frequency

If a beat fails with probability *p* per attempt and each failure costs *L* seconds of replay,
the expected replay overhead per clear is *L · p / (1 − p)*. At *p* = 0.5 a player spends as
long replaying as playing. Rules (ours):

- Expected replay overhead per beat ≤ 50 % of the beat's own `minutes`. Across the whole
  session, ≤ 25 % of `sessionMinutes`.
- Beats with a planned clear rate < 80 % restart at the beat's start (a checkpoint), never at
  the game's start. The retry is one click and under 3 s to playable.
- The rarer a failure, the more it may cost (a climax loss may cost the climax; a teach-beat
  slip costs seconds).
- Every loss screen names the cause and the moment ("Day 7, 10:40: the vault could not pay
  Mrs. Li, 3 customers waiting"). This is what the blind playtest checks as P1 "cannot
  understand why it lost".

## 7. Recovery

- **Avoid death spirals.** A positive feedback loop where losing makes you lose faster must have
  a brake: a recovery tool whose cost teaches (borrowing from the central bank at a penalty
  rate), or a soft floor.
- **Lose forward.** After a failure, the next attempt starts with one piece of information more
  (the clue now highlighted, the line drawn on the meter).
- **Recovery is a beat.** After the first big hit (the test), the next beat lets the player fix
  the damage using the rule. That is a twist or a rest with a goal, not dead time.
- **Keep the comeback honest.** Recovery must still require following the rules. A comeback
  that random play also gets is rubber-banding.
