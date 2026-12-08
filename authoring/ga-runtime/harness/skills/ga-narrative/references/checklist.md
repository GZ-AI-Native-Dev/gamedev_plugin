# Narrative review checklist

For the Narrative Designer & Writer, the builder, and the independent `ga-review` session.
Record the line key and replay step for each issue, plus a frame when placement or gesture matters.

## Narrative Designer & Writer pass

- [ ] Read the opening, one ordinary turn and a result aloud in each locale. Can a newcomer name
  who wants what and what they can touch? Can the reviewer recognize the speaker with names covered?
- [ ] Play the tempting move and the practiced move from the same starting state. The prop and
  outcome make the difference visible. The character wants something in both versions and speaks
  from what they saw. The player can retry with the same world controls.
- [ ] Play success, failure, waiting and danger. Each line fits the person and the moment. Repeat
  the event several times and watch for chatter, overlapping lines or a bark covering a warning.
- [ ] Compare the banner to the world event, including consecutive outcomes and ending screens.
  It names what just changed in plain words. Names and numbers belong to the correct event.
- [ ] Walk both replies through their return to play. Look for a promise, object, pose or line from
  a path the player never took. Skip the exchange and switch languages mid-line. The world action
  and its result still make sense.
- [ ] Watch the scene at desktop and phone size. The portrait stays with its visible speaker, words
  stay clear of the prop and the next action, and the longest lines fit. Include bilingual opening,
  mid-play and result evidence for visual review when the lines are shipped in a playable build.

## World and premise
- [ ] Every skill rule has a world law; every world law is a rule (`narrative.md` World laws table).
- [ ] Story ablation: replacing the domain's laws with arbitrary ones would break the story's logic, not just its nouns.
- [ ] Each rule is visible in the world before the beat that tests it (`dependsOn` order kept).
- [ ] Boundaries respected: simplified rules hold "here"; fictionalised ones are declared; contested ones are voiced by two characters.
- [ ] The role controls the skill-rule variables; the first screen shows face, system and clock without a paragraph.

## Cast
- [ ] 3–5 characters, each with function, want, need, flaw, and a distinct three-line voice sample.
- [ ] One character embodies the tempting shortcut and the world shows its cost.
- [ ] Silhouette test passed at play size (black shapes, every character identifiable); props tie to function.
- [ ] Names fit place and period, differ at a glance, are short, and are not real people or institutions.

## Consonance
- [ ] No text, sound, animation or reward praises a `K:violate` action (seeded run inspected).
- [ ] No `K:follow` action is mocked or punished by narration.
- [ ] Objectives never ask for what the rules punish.
- [ ] Named stakes move with real state variables.

## Words
- [ ] Every text block within budget (T1); required text per screen within budget or player-paced (T2).
- [ ] Auto-dismissing text shown long enough (T3); important moments replayable from the history or replay.
- [ ] Buttons are verbs; consistent terms for objects and actions; disabled states say why.
- [ ] Chinese copy passes lint (T4) and a native reader's review; English copy reviewed by a fluent reader.
- [ ] Both locale tables cover all player-facing strings. Text stays readable in the DOM and out of images.

## Failure and endings
- [ ] Each loss shows its world cause within ~1 s, then a consequence line (what → why → lever).
- [ ] No "Wrong!", no mocking sound or text; luck is distinguished from error.
- [ ] End recap shows the 2–3 decisive moments with real values; the player closes it.
- [ ] Ending computed from tracked variables; the four cells of the ending matrix exist; epilogue quotes this player's numbers and people.

## Accuracy and culture
- [ ] Claims table covers every factual sentence; each traces to a rule and source.
- [ ] Design records each simplification and fictionalised rule. Credits carry the source notes.
- [ ] Culturalization pass done (religion, history, ethnicity, maps, real entities, colours/numbers); rationale written for anything kept.

## Anti-patterns (any one is a defect)
- Opening lore dump; tutorial page; narrator lectures the rule that play should show.
- Quiz in costume (a character asks a question to unlock progress).
- The misconception as a cartoon villain or a marked group.
- Ending decided by the last click; a "wise" ending after a lucky win built on violations.
- Repeating barks; every character in the same voice; jokes in critical text.
- Text that vanishes before it can be read; walls of numbers on the end screen.
- Half-width punctuation, `!!`, `...` in Chinese; mixed terms for the same concept.

## Automatable checks

Implemented in `probe/text-audit.mjs` (runs the game with `__GA__`, `?seed=1`, cycling
non-idle actions with an idle every fourth step, snapshotting visible DOM text 120 ms after
each step):

| Id | Measure | PASS when |
|---|---|---|
| T1 block budget | for every unique visible text block that is not a control: Han characters (if mostly Chinese) or words | ≤ 60 Han / ≤ 40 words |
| T2 screen budget (advisory) | sum of visible non-control text per state | ≤ 200 Han / ≤ 120 words, else WARN (HUDs and logs inflate it; read the screen) |
| T3 auto-dismiss | for blocks with a running CSS animation whose last keyframe hides them: animation delay vs required time `max(1.5 s, Han ÷ 6)` or `max(1.5 s, words ÷ 3.3)` | delay ≥ required for all |
| T4 Chinese lint | regexes on every unique string: half-width `,.!?;:` adjacent to Han; `！！`/`？？`/`!?`; `...` or a single `…` after Han; full-width digits; single `—` after Han; Han directly touching Latin/digits (house-style warning) | no findings except the warning class |

Run: `node harness/skills/ga-narrative/probe/text-audit.mjs games/<id> --steps 60` from the repo root.

**Evidence, bank-run prototype (since archived), 2026-11-30 (16 steps to game end):** T1 FAIL: two end-screen
recap blocks of 79 and 67 Han characters; T2 WARN: 533 Han characters visible on the end
screen; T3 PASS (25 timed blocks, the ticker's 5 s delay covered the lines that appeared in this
run; the 49-character central-bank line did not occur); T4 PASS (no punctuation findings). The
recap does what `failure-and-endings.md` asks (it quotes this player's numbers per rule); it is
just too long per block. Regexes were mutation-tested on known-bad strings.

Proposed further checks (not implemented):
- **Consonance scan**: during the seeded informed and misconception-agent runs that `ga validate <dir> --only learning` performs, capture text that appears within 1 s after each `K:violate`
  action and flag praise words (好 / 棒 / 漂亮 / 成功 / great / nice / well done) for human
  review. WARN only: word lists are a screen, not a judge.
- **Doc lints**: `narrative.md` World laws table has one row per skill rule id in
  `knowledge.json`; Cast table has a row whose function names the misconception; ending matrix
  has four non-empty cells; every Claims row's rule id exists.
- **Replayability**: a log, history or in-game reference exists and contains the last N barks and
  consequence lines after a run.

## Sources

Budgets and their derivations: `writing-for-games.md`. Lint rules: `chinese-ui-copy.md`.
Consonance: `worldbuilding.md`. Failure and endings: `failure-and-endings.md`.
