# Pacing

Difficulty is how hard a beat is. Pacing is how the experience *feels* over time: intensity,
novelty, tension and release. They are related, but they are separate curves. Plan both.

## 1. Intensity curve

Schell (*The Art of Game Design*, 3rd ed., ch. 17 "Experiences Can Be Judged by Their Interest
Curves") treats an experience as a curve of the player's interest over time and judges it by
its shape. Plan a buildup, a short sustained peak, a fade and 30–45 seconds of relief before
the next buildup in fast action. Vary the spacing to keep peaks from becoming predictable,
give players time to recover and avoid a long wait with no decision.

Draw the curve for the whole session before you write `levels.json`: one point per beat, with
intensity on a 1–5 scale, next to intendedDifficulty.

Shape rules (ours, consistent with the sources above):

- **Hook.** The first 30–60 s holds a small, immediate interest spike (something happens because
  of the player's first action). It is not a difficulty spike.
- **Rising peaks.** Each peak is a little higher than the one before. The climax is the highest
  point, in the last 15–25 % of the session.
- **Valleys are short.** A rest lasts 30–90 s (or one short beat). Long enough to breathe and see
  the payoff, short enough not to drift. Booth's relax window is 30–45 s in a fast action game.
  A turn-based game can afford a little more.
- **Spacing.** Plan a release every 3–5 minutes of play. Three or more beats at high intensity
  without release fatigues players, and fatigue shows up as quits in the playtest.
- **End on a resolution.** After the climax, give a ≤ 60 s denouement: the recap that names the
  decisive choice and the rule behind it.

Intensity knobs, independent of difficulty: tempo of events, audio density, number of moving
things on screen, visible stakes (a crowd growing), countdowns, music layer, camera proximity.
A rest beat can be visually calm while the next threat is foreshadowed (a headline, a rumour).

**Difficulty against intensity.** They usually move together, but not always:
- a *test* can be quiet and tense (the decision is hard, the screen is calm);
- a *rest* can be visually busy (celebration) while being trivially easy;
- a *teach* beat must be low on both.

## 2. Tension and release

Tension comes from *uncertainty about an outcome the player cares about*. Build it with:

- **Visible stakes:** show what will be lost (coins in the vault, the crowd at the window).
- **Foreshadowing:** announce the threat before it arrives (rumour on day 6, run on day 7). The
  player then spends the waiting time preparing, which is where the rule gets applied.
- **Close outcomes:** Lomas et al. (2017) found suspense in close games motivating. Aim for
  informed wins with small margins (see difficulty.md, margins).
- **Delayed resolution with a clock:** maturities on a known day, a timer the player can see.

Release comes from *resolution plus reward*: the threat is met, the payoff is visible, the
player gets a moment of control with nothing pressing.

## 3. Session length planning

`sessionMinutes` comes from the clarify round (the four always-asked questions include session
length and device). Genre cards assume a 15–20 minute build. Budget:

| Part | Share of session | For 18 min |
|------|------------------|-----------|
| first beat (teach) | 5–10 % (≤ 2 min) | 1.5 min |
| other teach / practise beats | 35–45 % | 7 min |
| tests and twists | 25–30 % | 5 min |
| rests | 8–12 % | 1.5–2 min |
| climax | 10–15 % | 2–2.5 min |
| denouement / recap | ≤ 5 % | 0.5 min |

- Beats: 6–10 for 15–20 minutes. Average 1.5–3 minutes each. Under 1 minute is hard to
  measure, and over 4 minutes usually hides two beats.
- New-concept rate: ≤ 1 per 2 minutes averaged over the session. Total concepts for a 15–20
  minute game: about 6–10.
- `minutes` per beat must sum to `sessionMinutes` within ±10 %. The blind playtest reports
  actual times. A beat that runs > 1.5× its plan is a pacing defect even if it is not too
  hard.
- If a session must be interruptible (phone, classroom), end beats at natural save points and
  keep any beat ≤ 3 minutes.

## 4. The first minute

From the harness: the player acts on purpose within 30 s, with at most two controls, and learns
by doing. The `onboarding` gate checks ≤ 4 legal actions at the start and the blind player's
time to the first purposeful action.

Script it second by second in `design.md`:

| Time | What happens | Check |
|------|--------------|-------|
| 0–5 s | the opening scene shows the first target and result to aim for | nothing to read longer than one line |
| 5–20 s | the one thing to do is obvious (highlighted, centred, pulsing) | ≤ 2 controls exist |
| ≤ 30 s | first purposeful action, which the world answers visibly within 0.2 s | gate: ≤ 30 s |
| 30–60 s | a second action that varies the first; the first consequence of a knowledge rule appears | the player could say what the rule did |

The opening level of a side-scrolling platformer (as discussed in a 2015 developer interview)
is the standard reference. The first screen teaches movement, jumping and the first enemy
without text. Miyamoto has said that a first-time player with no prior knowledge will run into
the first Goomba and lose a life. That failure is expected, cheap and immediately legible,
which is exactly what a teach beat's failure should be.

## 5. The first five minutes

By minute 5 the player must have:

1. completed the core loop (observe → decide → act → world answers → read result) at least 3
   times;
2. seen one knowledge rule decide something, including one cheap failure caused by its
   misconception, and recovered from it;
3. seen the long-term goal and how far they are from it (progress visible);
4. faced at least one real choice with a cost;
5. had a first small success celebrated in the world (minute 1–2);
6. glimpsed something coming (foreshadowing), which gives them a reason to continue.

If the playtest shows the player still reading, still unsure what the goal is, or still without
a decision at minute 5, the opening is broken. Restructure the first two beats rather than
adding tutorial text.

## 6. Goal visibility

- Give the immediate objective a clear priority in the beat. Describe it in `levels.json`.
  Show it at the target, on a matching instrument or in a consistent part of the HUD.
  If the cue uses text, use the active locale and name a checkable outcome, such as
  “Keep both workstations powered.”
- The long-term goal (win condition) and progress toward it are always one glance away.
- When the beat changes, the goal changes with a visible transition (≤ 2 s, not modal).
- The goal must be checkable from the screen. If the player cannot tell whether they are
  meeting it, it is not a goal.
- Subgoals may chain within a beat (serve the queue → close the day), but only the active one
  is emphasised.
- Show the goal *in the world* when possible: three open spaces in a delivery tray, a flag on the map, or a
  target band on an instrument.
