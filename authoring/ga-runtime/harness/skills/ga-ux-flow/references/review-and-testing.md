# UX review, anti-patterns and usability testing

## 1. The UX lead's checklist

Walk it with the game open at 1920×1080, then 1280×720, 390×844 and 844×390, keyboard only for
one pass and touch emulation for another. Every "no" is an issue with a screenshot and a
severity (§4). Organised by Nielsen's ten heuristics (NN/g, 1994, reviewed 2024) plus the
game-specific questions a game UX lead asks.

**First contact**
- In the first 3 s, can I tell where I am, what I am, and what the goal is?
- At t0, what is the one thing I should do, and is it the most salient thing on screen?
- Can I act within 30 s without reading more than a few lines?
- Is anything blocking me (logo, modal, text wall, forced tutorial step)?

**Visibility of system status**
- Can I see every number that can end the game, its limit and its danger level?
- Did I ever lose, or nearly lose, without a warning one decision earlier?
- After each action, do I see within a blink what changed (delta chips, world reaction)?
- Are there limits, timers or counters I only learned about by hitting them?

**Match with the real world / the knowledge**
- Do labels use the player's words, not the designer's? Are the domain terms introduced in
  context before they matter?
- Does the world react the way the real thing would (crowd forms when trust falls)?

**User control and freedom**
- Can I back out of a confirm, undo a heavy action this turn, pause, and restart in one click?
- Does Esc always do the obvious thing?

**Consistency and standards**
- Same verb, same label, same place, same colour meaning everywhere? Turn button never moves?
- Do numbers in previews, HUD and end-screen ledgers use one format and reconcile?

**Error prevention**
- Does every button show its cost before I press it? Are previews honest?
- Are dangerous actions marked by more than colour, separated from frequent ones, confirmed or
  undoable? Are routine actions free of needless confirms?
- Does "end turn" warn about pending consequences?

**Recognition rather than recall**
- Do I ever need to remember a number, rule or limit from another screen to decide now?
- Are controls and the current objective always available to re-read?

**Flexibility and efficiency**
- Do the core actions have one-key shortcuts shown on the buttons? Can I skip animations by
  acting? Is a second run faster than the first?

**Aesthetic and minimalist design**
- Is the world the largest thing on screen? Is the HUD ≤ 30 % of a 16:9 screen?
- Is there text that nobody needs at this moment?

**Recognise, diagnose, recover from errors**
- When I lost, could I say why from the screen at the moment it happened? Does the end screen
  name the decision where it started and what would have helped? Is the explanation consistent
  with the numbers shown?

**Help and documentation**
- Are hints contextual, anchored, dismissed by doing, and escalated only when I stall?

**Game feel**
- Does every input answer within 100 ms? Do big, knowledge-relevant events feel bigger than
  routine ones? Is any juice decorative rather than informative?
- Do animations ever make me wait? Do sounds distinguish good from bad?

**Layout and devices**
- At each test size: anything cut off, overlapping, scrolled away, or covered by a toast or
  card? Is the world drawn on phones? Modal buttons inside the viewport? Targets ≥ 44 px?

**Accessibility**
- Everything playable by keyboard with a visible focus? Colour never the only cue? Reduced
  motion removes shake and big motion? Text at 200 % still works? No flashes > 3/s?

## 2. Anti-patterns (each seen in real playtests or reviews unless marked)

| Anti-pattern | Why it hurts | Fix |
|--------------|--------------|-----|
| **Silent costs**: a button with no price ("关门谢客" −30 confidence) | the player experiments and the experiment decides the game (bank-run P2) | preview on the button (hud-ui §3), honesty check U4 |
| **Costs only in the post-mortem**: fire-sale losses visible only on the end screen | learning happens after it could help | deltas on the button and in the HUD at the time |
| **Discover-by-failing limits**: once-per-day actions vanish after use | feels arbitrary; punishes curiosity | "今天还可 1 次" on the button; keep it disabled with the reason |
| **Cliff meters**: a meter goes from safe to game over with no warning state | the player cannot tell why they lost (P1) | caution/danger states, warning ≥ 1 decision before failure (U9) |
| **Pending-consequence turn button**: "打烊（3 人没办完）" without the cost | ends runs on the last click | show the cost and confirm in place |
| **Unexplained side effects**: a good action silently costs a meter (central-bank borrow, −12 confidence) | teaches the wrong lesson | preview + a cause line at the moment |
| **Growing cards over the HUD** at 390×844 | critical numbers hidden | fixed regions; cards scroll inside their own region (U8) |
| **World vanishes on phones** | the game becomes a form | phone layout keeps the world ≥ 30 % (U8) |
| **Clipped modal buttons** ("再经营一次" at the bottom edge) | the replay path breaks | modal fits the viewport (U8, U21) |
| **Toast over the decision area** for a whole day | blocks reading the decision | toast lane outside tier-1 region, auto-dismiss, log |
| **Text-panel dominance** (~40 % of the screen) | reads as a spreadsheet, not a world | HUD ≤ 30 %, move information into the world |
| **Tutorial wall**: several "Next" modals before play | delays TTFPA, nobody reads it (general practice) | teach by doing, anchored prompts |
| **Confirm everything** (general practice) | confirm fatigue; players click through the one that matters | confirm only heavy/fatal, prefer undo |
| **Hover-only information** (general practice) | missing on touch, slow with a mouse | preview on the face |
| **Juice everywhere** (Kelly, the developer conference 2014) | important events stop standing out; clashes with the world | juice budget by event rank |
| **Animation lock** (general practice) | input ignored while things move feels broken | animate toward state; input fast-forwards |
| **Colour-only danger**: red button means "bad" and nothing else | 1 in 12 men cannot rely on it | icon + text + cost |
| **Moving targets**: buttons reflow as content changes | misclicks, pointing-time model penalty | stable positions; reserve space |
| **Verdict contradicts numbers** (end screen says "吃了亏" next to a profit) | destroys trust in all feedback | generate verdicts from the same numbers shown |

## 3. Usability-test protocol (think-aloud)

Use it for human tests at every milestone and as the frame for the blind agent playtest.

**Participants.** 5 per round from the target audience (who is learning, from `brief.md`);
fix, then test again: three rounds of five find more than one round of fifteen (Nielsen 2000:
5 users find ~85 % of problems when each finds ~31 %). Include at least one participant with an
access need when possible (game guidance intermediate). For agent blind tests, run ≥ 2 independent
sessions; calibrate against at least one human round per game, because an agent is not a person
(it reads every word, never gets bored, and plays by screenshots).

**Setup.** One desktop (1920×1080 or a laptop) and one phone (or 390×844 emulation). Screen and
voice recording; the click log (`__GA_LOG__`). Facilitator plus a note-taker. No design
documents in the room.

**Briefing (read verbatim).** "We are testing the game, not you. Please think aloud: say what
you are looking at, what you are trying to do and what you expect to happen. I will not help;
if you get stuck, say so and try what you would try at home."

**Tasks** (one at a time; do not reveal later tasks):
1. *First contact*: "Here is a game about <learning goal>. Play it." No other words. Measure
   TTFPA, first-minute confusion events, words read.
2. *Core loop*: "Keep playing until <beat 2 goal>." Success, errors, hesitations.
3. *Consequence prediction*: before 5 heavy actions the facilitator asks once, "What do you
   think that will do?" — then the player acts. Record the **expectation match rate**
   (prediction matched the outcome in direction and rough size). Target ≥ 80 % (house rule). A
   low rate means previews or the conceptual model are wrong.
4. *Recovery*: after the first serious setback or loss: "What happened?" The player must name
   the cause and the decision behind it without help.
5. *Narrow screen*: 2 minutes on the phone layout.
6. *Retell*: "In your own words, what did the game teach?" Compare with the knowledge map.

**Allowed prompts** (only when silent ≥ 10 s): "What are you thinking?", "What are you looking
for?", "What do you expect to happen?" Never name a control, never confirm a guess, never ask
"Did you see X?" (NN/g: prompts can change behaviour; mark and discard biased segments).

**Measures.**

| Measure | Target |
|---------|--------|
| TTFPA (median) | ≤ 30 s; > 60 s or giving up = P1 |
| First-minute confusion events | 0 |
| Task success (1, 2, 4) | ≥ 4 of 5 participants |
| Expectation match rate (task 3) | ≥ 80 % |
| Loss explained correctly (task 4) | 5 of 5 |
| Layout defects on phone (task 5) | 0 P0–P2 |
| Retell contains the core rule | ≥ 4 of 5 |

**Debrief**: best moment, worst moment, one thing to change, would play again (0–10).

## 4. Severity

Nielsen's scale (NN/g, 1994) rates usability problems 0–4 by **frequency** (how many hit it),
**impact** (how hard to overcome) and **persistence** (once or every time). Map it to the
harness scale used in `playtest.json`:

| Nielsen | Meaning | Harness | Typical game example | Gate |
|---------|---------|---------|----------------------|------|
| 4 catastrophe | must fix before release | **P0** cannot continue | soft lock, blank screen, action unreachable on a layout | blocks |
| 3 major | high priority | **P1** cannot tell what to do or why they lost | loss without warning, TTFPA > 60 s, critical meter hidden on phone | blocks |
| 2 minor | low priority | **P2** friction they got past | silent costs, limits discovered by hitting them, clipped modal button | fix in the UX pass before blind play |
| 1 cosmetic | if time allows | **P3** polish | spacing, slightly late feedback | fix in polish rounds |
| 0 | not a problem | — | — | — |

Escalation rules: a P2 that hits ≥ 3 of 5 participants, or decides the outcome of a run, is a
P1. A problem on a phone layout has the same severity as on desktop. Any failure of a
the web accessibility standard Level A criterion is at least P1 (house rule).

**Report each issue as**: id, severity, where (state + viewport), what happened (observed, not
interpreted), evidence (shot path, log time), frequency (n of N), the flow.md section that owns
it, and the proposed fix. Route fixes per harness/README.md stage 10: a missing preview is a design
(flow.md §7) problem, not a CSS tweak.
