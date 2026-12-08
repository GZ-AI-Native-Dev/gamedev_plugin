# Writing `design/levels.json`, and what the gates check

Schema: `harness/kits/schemas/levels.schema.json` (frozen). `version: 1`, optional `sessionMinutes`, and
`beats` (≥ 3), each with `id`, `kind`, `intendedDifficulty` (1–5), `rules`, `newConcepts`,
`goal`, and optional `minutes`.

## 1. Field by field

| Field | Write | Avoid |
|-------|-------|-------|
| `id` | short, stable, lowercase: `d1-open`, `run`. **Exactly** what `window.__GA__.phase()` returns during the beat | ids that change with the seed; reusing an id for two beats |
| `kind` | the beat's job (beats-and-skill-atoms.md §2) | labelling a hard beat `practise` to make the curve look tidy |
| `intendedDifficulty` | your prediction for the intended player, on the band scale below | all 3s; difficulty that only rises |
| `rules` | every knowledge rule id whose correct use *matters* for the outcome in this beat | rules that are only mentioned in text |
| `newConcepts` | the 0–2 atoms first introduced here, as player-facing noun phrases | listing every UI label; re-listing a concept introduced earlier |
| `goal` | one checkable outcome, ≤ 80 characters when displayed from the locale table during the beat | instructions ("Click X"), two goals joined by "and" |
| `minutes` | planned duration for a first-time player | omitting it (the pacing review needs it) |
| `sessionMinutes` | the sum of `minutes`, from the brief's session length | a number unrelated to the beats |

**Difficulty band scale** (what the integers mean). Use the same scale across games so
reviewers can compare.

| Band | Meaning for the intended player | Target clear rate (mid-ladder agent / first-time human) |
|------|----------------------------------|----------------------------------------------------------|
| 1 | cannot really fail; failure is a cheap demonstration | ≥ 97 % |
| 2 | fails only through the misconception, and recovers in the same beat | 90–97 % |
| 3 | needs the rule applied with some care; occasional loss of the beat | 75–90 % |
| 4 | needs the rule under pressure or two rules combined; losses expected | 60–80 % |
| 5 | the climax; all rules, little slack | 45–70 % |

**How `phase()` should behave:** it returns the id of the beat whose goal is on screen. It
changes at the moment the new goal appears, not when the animation ends. It is a pure function
of state, so it survives `snapshot`/`restore`. After a win or loss it keeps the id of the beat
in which the episode ended.

## 2. Worked example: bank-run pacing

| Days | Beat | Rules |
|------|------|-------|
| 1–2 | teach: deposits fill the vault, a safe loan, first night interest | K1, K3 |
| 3–5 | practise: risky borrowers with high rates appear; first maturities and defaults | K2 |
| 6–7 | foreshadow: the paper hints at a bank lending out everything; a thin vault starts whispers | K1 |
| 7–8 | test: the run, a queue of withdrawals | K1, K4 |
| 9–12 | twist: recovery; the rate dial and risky loans tempt you to make up losses | K2, K3 |

1. **Days 1–2 introduce too much**: serving, lending, the vault, nightly interest and the rate
   dial (K1 and K3 together) make ≥ 4 concepts in one beat. That fails `≤ 2 newConcepts`.
2. **K4 is first met in the test.** The central bank window is the rule's mechanic, and the
   first time the player can need it is during the run. That violates "teach before test" (K4's
   first beat is `test`).
3. **K2 has no teach beat.** Risky borrowers arrive inside a practise beat together with
   maturities and defaults. That can pass (practise may introduce one concept), but two new
   concepts and a new rule in the same beat is a wall.
4. **No rest after the run**: the twist (recovery under temptation) follows the peak
   immediately, and the session's highest intensity is in the middle rather than near the end.
5. **No climax beat**: the last stretch (days 9–12) is a twist, so the game ends on a long tail.

The revised plan adds a safe shortfall on day 6 and a second rumour near the end.

```json
{
  "version": 1,
  "sessionMinutes": 19,
  "beats": [
    { "id": "d1-open", "kind": "teach", "intendedDifficulty": 1, "rules": ["K1"],
      "newConcepts": ["serve a customer", "approve a loan"],
      "goal": "Serve today's two customers", "minutes": 1.5 },
    { "id": "d2-reserve", "kind": "practise", "intendedDifficulty": 2, "rules": ["K1"],
      "newConcepts": ["reserve line on the vault"],
      "goal": "Close the day with the vault above the line", "minutes": 2 },
    { "id": "d3-rate", "kind": "teach", "intendedDifficulty": 2, "rules": ["K3", "K1"],
      "newConcepts": ["deposit-rate dial"],
      "goal": "Grow deposits without losing money overnight", "minutes": 2 },
    { "id": "d4-clues", "kind": "teach", "intendedDifficulty": 2, "rules": ["K2"],
      "newConcepts": ["borrower clues", "maturity and default"],
      "goal": "Lend only to borrowers who will repay", "minutes": 2 },
    { "id": "d5-defaults", "kind": "practise", "intendedDifficulty": 3, "rules": ["K2", "K1", "K3"],
      "newConcepts": [],
      "goal": "End day 5 with more capital than you started", "minutes": 2.5 },
    { "id": "d6-window", "kind": "teach", "intendedDifficulty": 2, "rules": ["K4", "K1"],
      "newConcepts": ["central bank window"],
      "goal": "Pay every withdrawal today, even if you must borrow", "minutes": 1.5 },
    { "id": "d7-run", "kind": "test", "intendedDifficulty": 4, "rules": ["K1", "K4"],
      "newConcepts": [],
      "goal": "Keep the doors open through the run", "minutes": 2.5 },
    { "id": "d9-calm", "kind": "rest", "intendedDifficulty": 2, "rules": ["K4", "K3"],
      "newConcepts": [],
      "goal": "Repay the central bank", "minutes": 1.5 },
    { "id": "d10-tempt", "kind": "twist", "intendedDifficulty": 4, "rules": ["K2", "K3", "K1"],
      "newConcepts": [],
      "goal": "Rebuild capital without chasing risky loans", "minutes": 2 },
    { "id": "d12-rumour", "kind": "climax", "intendedDifficulty": 5, "rules": ["K1", "K2", "K3", "K4"],
      "newConcepts": [],
      "goal": "Finish day 12 with capital ≥ 50 and the doors open", "minutes": 1.5 }
  ]
}
```

Why this works:

- 7 concepts over 19 minutes (one every ~2.7 min); every beat ≤ 2; test, twist, rest and
  climax beats introduce none. K2's two atoms (read the clues, see a default arrive) are taught
  together in d4 because one is the feedback of the other.
- Rule order: K1 (no deps) in d1; K3 (needs K1) taught in d3; K2 (no deps) taught in d4; K4
  (needs K1) taught in d6 on a small, safe shortfall, then tested in d7. Every rule appears in
  ≥ 2 beats and in a test, twist or climax beat.
- Curve: 1, 2, 2, 2, 3, **2**, 4, **2**, 4, 5. Three teeth: (1→2→2→2→3), (2→4), (2→4→5). Every
  beat that introduces a concept sits at difficulty ≤ 2; never more than 2 rises in a row; each
  peak ≥ 4 is followed by a drop, except the climax, which is the unique maximum in the last 8 %
  of the session.
- Intensity: a hook in d1 (coins fly into the vault), foreshadowing in d6 (the paper's rumour),
  a peak in d7, release in d9, the final peak in d12, then the recap.
- Bank-run implementation note: `phase()` maps day ranges to ids (day 1 → `d1-open`, day 2 →
  `d2-reserve`, ..., days 7–8 → `d7-run`, day 9 → `d9-calm`, days 10–11 → `d10-tempt`,
  day 12 → `d12-rumour`).

The Difficulty section of `design.md` then states, per beat, the knob ("d7-run: withdrawal
volume 25 % → 45 % of deposits if the vault was thin; temptation: closing the doors looks like
it saves cash") and the predicted clear rate from the band table.

## 3. The gates: definitions and proposed defaults

These are proposals for the gate implementer. Each lists a default, how strict it is, and why.
The current values in `harness/cli/lib/suites.mjs` (work in progress at the time of writing) are noted
where they differ.

### G1. Concepts per beat (static, `onboarding`)

- **Fail** if any beat has `newConcepts.length > 2`.
- **Warn** if a `test`, `climax` or `rest` beat has any new concept, if a `twist` has > 1, if a
  `teach` beat has 0, or if a concept string repeats across beats.
- Why 2: one-at-a-time is the norm in the strongest puzzle games (Linehan et al. 2014). 2 allows
  a control to arrive with the rule it carries.

### G2. First beat easy (static + measured, `onboarding` / `difficulty`)

- Static: `beats[0].kind === "teach"` and `intendedDifficulty ≤ 2` (current code agrees);
  recommend 1.
- Measured: random-agent survival of the first beat **≥ 0.85** (current: 0.70), and the
  informed agent **never** loses in the first beat (0 of all episodes).
- Why 0.85 rather than 0.70: with 40 random episodes, a beat whose true survival is 0.75 still
  fails a 0.70 bar 18 % of the time from noise alone. More importantly, a teach beat that kills
  30 % of uninformed players is not a teach beat. Random play is a floor for a first-time human,
  so the first beat should survive it nearly always. Use ≥ 0.70 as an absolute floor if 0.85
  proves too strict for genres where random clicks are extreme (timing-arcade).

### G3. Rule order (static, needs `knowledge.json`)

- **Fail** if a rule appears in a beat before any of its `dependsOn` rules has appeared.
- **Fail** if a rule's first beat has `kind` `test`, `twist` or `climax`.
- **Warn** if a skill rule appears in < 2 beats, or never in a test, twist or climax beat.

### G4. Plan matches measurement (measured, `difficulty`)

Measured difficulty per beat = hazard (losses in the beat ÷ entries into the beat), aggregated
over agent episodes.

- **Minimum measurable beats**: a beat counts if it has ≥ 10 entries by default. Require
  at least three measurable beats.
  Why: with 5 entries the standard error of a hazard near 0.3 is about 0.20, so a two-band
  difference cannot be told apart from noise.
- **Rank agreement**: Spearman ρ between `intendedDifficulty` and measured hazard over measurable
  beats must reach the minimum for *n*. The table also gives the chance of reaching ρ ≥ 0.5
  with a random order of distinct ranks.

  | n beats | P(ρ ≥ 0.5) if the plan were a random guess | Gate minimum ρ |
  |---------|--------------------------------------------|----------------------------------------|
  | 3 | — | 0.90 |
  | 4 | 0.21 | 0.90 |
  | 5 | 0.23 | 0.80 |
  | 6 | 0.15 | 0.66 |
  | 7 | 0.13 | 0.57 |
  | 8 | 0.11 | 0.55 |
  | 9 | 0.09 | 0.50 |
  | ≥ 10 | ≤ 0.07 | 0.50 |

  Why: at 5 beats a flat 0.5 passes 23 % of plans that are pure guesses, so the gate would not
  catch a reversed or random plan. Ties in intendedDifficulty (common with integers 1–5) widen
  the null further, so treat these minimums as lower bounds. Keep the `mut-revplan` fixture
  (reversed plan) as the mutation test that must fail.
- **No gross inversions** (works even at small *n*): fail if any pair of measurable beats has
  `intended(a) ≥ intended(b) + 2` while `hazard(a) < hazard(b) − 0.10`. In words, a beat planned
  two bands harder must not measure clearly easier.
- **Sawtooth sanity** (warn): every `rest` beat measures easier than the beat before it. The
  `climax` is in the top two measured beats.

**Measurement caveats** (see difficulty.md §3): the pooled sample combines random and
noisy-informed play (30% random moves). A delayed loss counts in the beat where it surfaces.
Compare hazards by policy when diagnosing the plan. The pooled hazard can fall even when each
policy's hazard rises, because later beats can receive more of their entrants from the stronger
policy. For a standalone level, a useful diagnostic is its clear rate under noisy play from
the same reset state at the level entrance.

When late beats are hard to reach, predeclare `mortalityCohorts` in `design/levels.json`
before measuring. Each entry has a `beat` ID and `routes`, an array of
`{"seed": 3001, "actions": ["cross", "enter"]}` replays. Use at least 10 distinct
seeds per beat, or the higher manifest minimum. Each route starts at reset with legal
inputs and ends at the first playable decision in the named beat. Choose representative
routes and seeds before seeing their measured hazards.

The same random and noisy policies each play from the replayed entrance until they
leave the beat or the run ends, within the ordinary episode step budget including the
prefix. The gate uses the conditional hazard for a non-opening beat only when its
full-run sample misses the minimum. It reports both estimates and the source of each
row used for rank agreement. Opening survival always uses the original full-run
cohort. Choose this model or campaign turn pressure.

### G4b. Campaign turn pressure

Use `turnPressure` in `design/levels.json` when persistent systems determine the challenge.
For example, a city can accrue required upkeep as it expands, or an opponent can bring more
units into attack range. Keep the beats for pacing, rule order and opening survival.

```json
{
  "turnPath": ["season"],
  "pressurePath": ["ledger", "upkeepShare"],
  "checkpoints": [
    { "turn": 0, "intendedDifficulty": 1 },
    { "turn": 4, "intendedDifficulty": 2 },
    { "turn": 10, "intendedDifficulty": 3 },
    { "turn": 18, "intendedDifficulty": 5 }
  ]
}
```

- Derive the metric from a consequence the simulator actually resolves, such as mandatory
  upkeep divided by a fixed supply budget. Use one normalization across the campaign and
  document the units, denominator and consequence it predicts. The clock, planned bands and
  milestone completion are unsuitable as pressure readings. Changing a pressure mechanic
  should change the metric and the world it measures. Populate the metric in the shared
  simulation state so browser and headless replays agree. Keep hidden inputs out of observations.
- Pick at least three checkpoints at exact game-clock turns, beginning at zero. The final
  planned band must be at least two higher than the opening band. The clock must be a
  nondecreasing integer. The gate reads `state()` on the first playable state of each
  checkpoint and expects a finite pressure in [0, 1]. Choose checkpoints that the informed
  policy will reach before early victories can end the campaign.
- `ga` replays the informed agent's action traces. It compares mean pressure on the same
  seeds at every checkpoint, requiring at least 10 complete traces by default. It reports
  reach counts and keeps opening mortality and rule-order checks. The same rank thresholds
  and two-band inversion check apply. The final pressure must also exceed the opening by at
  least 10 percentage points on the fixed scale.
- Playtest that the measured pressure makes decisions consequential. Test a flat or reversed
  rule schedule against the same plan. Human difficulty and the held-out RL task ladder
  still need their own evidence.

### G5. No single-action-type policy wins (measured, `dominance`)

Mono policy for type *T*: whenever an action of type *T* is legal, take it; otherwise play
neutrally (random or idle, stated in the gate). Type = action id without a trailing numeric
suffix (the current convention; games should give same-function actions the same id prefix,
for example `approve`, `approve-2`).

- **Fail** if any mono policy's win rate ≥ **0.50** (the owner's rule).
- **Recommend** as the target and warn level: < 0.25 *and* ≤ informed − 0.30 (the same gap as
  `learningGap`). Why: with informed at the minimum 0.60, a mono policy at 0.49 passes the hard
  rule while being nearly as good as understanding the game. The relative rule catches that.
- **Episodes**: ≥ 40 per type (current: max(10, randomEpisodes/2) = 20). Why: with 20 episodes,
  a policy whose true win rate is 0.40 measures ≥ 0.50 about 25 % of the time (false fail), and
  one at 0.55 measures < 0.50 about 25 % of the time (false pass). With 40 episodes these fall
  to about 13 % and 21 %. Alternatively, fail only when the Wilson 90 % lower bound is ≥ 0.50.

### G6. Advisory metrics (report, do not fail yet)

| Metric | Healthy | Meaning when off |
|--------|---------|------------------|
| temptation rate in `test` beats: share of offered `K:violate` actions that a depth-1 greedy agent picks | ≥ 0.5 | the misconception is not tempting, so the test is too easy |
| informed median win margin | +10 % to +40 % over the win line | > +60 %: lame duck; < +5 %: luck |
| decided-at: earliest point where `progress()` predicts the result with ≥ 90 % accuracy | ≥ 70 % of the episode | the end is a formality |
| depth-1 greedy win rate | ≥ 20 points below informed | the rule has no delayed consequence |
| ablate each core action type (informed forbidden *T*) | win rate drops ≥ 10 points | dead or redundant action |
| `sum(minutes)` vs. `sessionMinutes` | within ±10 % | the plan is incoherent |
| blind playtest actual minutes per beat | ≤ 1.5× plan | pacing defect |

## 4. Self-check before hand-off

- [ ] `levels.json` validates against the schema; ids match `phase()` exactly.
- [ ] Beat 1: teach, difficulty 1, ≤ 2 controls, ≤ 2 minutes.
- [ ] ≤ 2 new concepts everywhere; 0 in test, rest and climax.
- [ ] Rule order respects `dependsOn`; no rule first appears in a test, twist or climax.
- [ ] Sawtooth: beats that introduce a concept sit at difficulty ≤ 2 (or no harder than the beat
      before); ≤ 3 rises in a row; a drop after every peak ≥ 4 except the climax; climax unique
      maximum.
- [ ] `minutes` sum to `sessionMinutes` ±10 %; 6–10 beats for 15–20 minutes.
- [ ] Every goal is one checkable outcome, ≤ 80 characters.
- [ ] Difficulty section names the knob and the predicted clear rate per beat.
- [ ] Balance section has the resource flow table and the mono / ablation expectations.
