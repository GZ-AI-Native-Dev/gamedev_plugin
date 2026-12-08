# Onboarding

Let the player discover what they can do, why it matters, and what goes wrong through play.
Write it as a script in `design/flow.md` §4–5 and measure it in every playtest.
The [first-minute kit](../kit/README.md) runs the same steps from JSON and attaches guidance to
DOM, `phaser` or 3D renderer objects.

## The first two actions

1. Write one goal line in the player's words, such as “Get the cargo boat past the gate.”
   Show it on the first interactive screen and mark it with `data-ga-goal`.
2. Put one action prompt by the object that will change. Mark it with
   `data-ga-prompt="<action ID>"`, close to an enabled `data-ga-action="<action ID>"`.
   Both the prompt and the action label should say what the player can do. If the label is
   rendered beside the control, link it with `data-ga-label-for="<action ID>"`.
3. A real click changes the game state. Name the consequence next to the object and make
   it visible in the world. Mark the live line with `data-ga-confirmed="<first action ID>"`.
4. Replace the first prompt with a prompt at the next available action. Keep the consequence
   visible alongside it long enough to read both. Complete the sequence within 60 seconds
   and use the same action IDs in both locales. Record the first ID in
   `ga.json.onboarding.firstAction`.

The browser checks the opening at the game's declared viewport in both locales. It follows the
first two prompts, samples the first minute of that path and compares an idle run. It checks visible
text of at least 12 CSS px and verifies that each prompt is within 96 CSS px of an on-screen
click point. Use the `readability` and `i18n` checks for contrast and responsive layouts.
The `notext` suite temporarily hides text as a separate pressure test. Normal play still
requires readable labels on sampled non-idle controls, including controls with icons.

## First-look test

Run `ga verify <dir> --only onboarding,copy,firstlook`. A fresh model CLI session gets just
one screenshot and a short question sheet. The first screenshot asks what the game is about,
what the goal is and what to click first. A separate session gets the screenshot after the
click and answers what just happened and what to click next. Repeat in both languages. The
five seconds describe the intended glance. The model's wall-clock response time can include
service latency. A human check uses a five-second glance, then asks the same questions without
naming the controls or showing the second screenshot first.

In `ga.json.firstlook`, add a `zh-CN` and an `en` key, each with the fields `about`, `goal`,
`firstAction`, `confirmed` and `nextAction`. Each field takes one to eight short accepted
phrases in that language. For example, `firstAction` can accept “Raise the gate” and
“Raise the gate button,” and `confirmed` can accept “The gate is up” and “The gate opened.”
Use only equivalent answers a newcomer could give from the image. Freeze these phrases before
review, and keep them out of the playable directory and the review prompt. The verifier
compares whole phrases after punctuation, spacing and case normalization. All answers must
match. A click answer may include “Click … button” or “点击…按钮” around the control name.
Review failures name the missed question. A host that produces no verdict leaves the
gate pending. Run a local, signed-in `codex` session. Set `GA_FIRSTLOOK_MODEL` or
`GA_FIRSTLOOK_SERVICE_TIER` to select the host's model or service tier when needed. The
suite sends the capture to that host and saves screenshots under the run's QA shots directory.

## The three windows

| Window | The player must have... | Fails if... |
|--------|-------------------------|-------------|
| **0–3 s** | seen a meaningful first frame: the world, the one thing to act on, the goal line | logo walls, a blank canvas, a text wall, a settings screen |
| **t0** (first interactive frame) | one obvious, enabled, unobstructed non-idle action, and at most 4 actions in view | the only enabled control is "Next"/"OK"/"End turn" |
| **≤ 30 s** | done the core action on purpose and seen the world answer it | time to first purposeful action > 30 s for a blind first-timer (bank-run round 2: 40 s) |
| **≤ 60 s** | closed the core loop once (observe → decide → act → world answers → read result), knows the goal and the one meter that can end the game | the player cannot say what they are trying to do, or what is dangerous |
| **≤ 5 min** | used every core verb (≤ 2 new per beat), met the first threat in a safe, telegraphed form, and seen one knowledge rule bite in the world | a verb or a limit is first discovered by failing at it (bank-run: "once per day" limits) |

The design already requires "act on purpose within 30 seconds, with at most two controls
introduced" (ga-game-design). This file says how.

## Teach by doing

- **Show → try safely → prove it.** Introduce one ability at a time; let the player try it
  where it cannot hurt; then present a situation that needs it .
- **The first situation has one sensible answer.** Bank-run day 1: a depositor, one button
  "收下存款". The point of the first action is to learn the verb and see the answer, not to
  test judgement.
- **The second situation introduces the first real trade-off** with its cost on the button.
- **The first failure risk arrives telegraphed and survivable**: the warning shows, the
  player has a turn to react, and a mistake costs part of a meter, not the run.
- **Learning through play** is the design philosophy Miyamoto describes for World 1-1: the
  level is built so the player understands "gradually and naturally"; the first enemy is the
  one you can defeat by the move you already know.
- **Safe space to experiment.** The bank-run tester pressed "关门谢客" "as an experiment" and it
  decided the game. Players experiment; make experiments cheap: preview, undo within the turn
  (the Game API's `snapshot`/`restore` make this free), or a practice day. game guidance intermediate:
  "Include a means of practicing without failure".

## Affordances and signifiers (Norman)

From *The Design of Everyday Things* (Norman, revised 2013, ch. 1–2):
- **Affordance**: what an object lets you do. **Signifier**: the perceivable sign of where and
  how to act. On a screen almost everything is a signifier problem: a canvas sprite affords a
  click only if the code made it a hotspot, and the player knows only if something signals it.
- **Discoverability, feedback, conceptual model, mapping, constraints** are the other levers.
- **Gulf of execution** (how do I do what I want?) and **gulf of evaluation** (did it work, what
  happened?) are the two gaps to close: signifiers and previews close the first, immediate
  feedback and cause lines close the second.

Applied to a web game:

| Element | Signifiers it needs |
|---------|---------------------|
| DOM button | raised/filled shape, `cursor: pointer`, hover and pressed states, visible focus ring, verb label |
| Canvas hotspot | hover outline or glow; idle pulse when it is the thing to do; cursor change; the same hotspot is a `[data-ga-action]` element |
| Draggable/sliding thing | do not rely on drag; give buttons (web accessibility criterion 2.5.7) |
| Disabled action | stays in place, greyed, with the reason ("金库不够：还差 6") rather than vanishing |
| Limited action | uses left on the face ("今天还可 1 次") before the first use |
| Dangerous action | danger style **plus** an icon and the cost in words, never colour alone |
| Meter | number, limit, threshold mark; see hud-ui §6 |

Mapping: controls sit next to what they control; a rate dial goes up/right for "more"; the
order of buttons follows the order of the decision (look → choose → commit).

## Progressive disclosure

Show what is needed now; reveal the rest when it becomes useful (NN/g, Nielsen 2006: put
everything frequently needed on the initial display, keep it short, make the path to the rest
obvious, ≤ 2 levels).

- Unlock controls with the beat that needs them (`design/levels.json` `newConcepts`, ≤ 2 per beat).
- Hidden is not the same as undiscoverable: if a later tool matters for planning now (the
  central bank as a lender of last resort), show it locked with when/why it opens.
- Advanced detail (formula, full ledger) sits one click away, never in the way.

## Tutorials that do not block

- **Never freeze the game behind text.** No "Next, Next, Next" modals. game guidance basic: "Allow
  players to progress through text prompts at their own pace"; "Include interactive tutorials".
- **Anchor the prompt to the object**, next to the action it refers to, as a verb + object
  ("收下这笔存款"): ≤ 12 English words / ≤ 20 CJK characters (house rule).
- **Dismiss by doing.** The prompt goes away when the player performs the action, not by an OK
  button.
- **One instruction at a time.** Two prompts on screen = neither is read.
- **Escalate only when the player stalls** (house rule, tune with playtests): after the first
  two prompted actions, 5 s idle at a decision with an obvious action → pulse the primary action;
  10 s → show the anchored prompt;
  20 s → point at it (arrow/hand). Reset on any input. Never escalate during reading of an event.
- **Skippable and replayable.** A returning player skips; anyone can reopen the controls and
  the current goal (game guidance intermediate: "Indicate / allow reminder of controls", "...of current
  objectives during gameplay").
- **Contextual help at the moment of need**, e.g. the first time the vault drops under the
  reserve line, a one-line note anchored to the line, once (game guidance intermediate: "Include contextual
  in-game help / guidance / tips").

## Measuring time to first purposeful action (TTFPA)

**Definition.** Seconds from the first interactive frame (Game API ready and first frame drawn)
to the first non-idle action that the player **chose with an intention they can state** ("I took
the deposit to get cash in the vault"). Clicks made "to see what it does" are exploration and do
not count, but log them (exploration that has consequences is a design smell, see above).

**Instrument it.**
- Log every `[data-ga-action]` click with a timestamp relative to the first interactive frame,
  outside the rules (proposed: the kernel records `{t, id}` into `window.__GA_LOG__`; the
  blind pack saves it). Rules stay deterministic; the log is view-side.
- The blind tester writes the intention at each early decision (PLAYTEST.md already asks for
  "the first moment you did something on purpose, and how long it took").
- Human tests: think-aloud; mark the moment of the first stated intention.

**Thresholds.** Median TTFPA ≤ 30 s over testers; any tester > 60 s or giving up = P1 (cannot
work out what to do). Also record: first-minute confusion events (≥ 5 s without input while
saying they do not know what to do) — target 0; and words on the t0 screen excluding button
labels — target ≤ 40 English words or ≤ 80 CJK characters (house rule; at ~4 words/s that is
≤ 10 s of reading).

**Diagnose a slow TTFPA** by where the time went: reading (too much text) → cut; searching
(cannot find the action) → spatial flow and signifiers; hesitating (fear of consequences) →
preview and undo; waiting (intro animation) → let input in at once.
