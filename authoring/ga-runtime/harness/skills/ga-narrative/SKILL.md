---
name: ga-narrative
description: Write the world, cast and words of a Game-Anything game. Develop world laws, character voices, dialogue that acts on game state, environmental storytelling, localized copy and subtitles, portrait and voice direction, readable failure and endings that reflect play. Writes design/narrative.md and supports Ink dialogue production. Use at stages 4–6 and whenever player-facing text is written. Not for game rules (ga-game-design) or visuals (ga-art-direction).
---

# Narrative

Inputs: `brief.md`, `requirements.json`, `design/knowledge.json`, `design/concept.md`,
`design/design.md`. Output: `design/narrative.md` (format in
`references/narrative-md-template.md`), then localized player-facing copy in `game/i18n/`.
Runs at stages 4–6, after the concept is picked and alongside `ga-art-direction`.

Start with what the player does in the world. Give people something they want from that activity
and put the domain's rules between them and the result. Let the bowl, rope or lamp show what their
choices cost. Use a line when it gives a person a voice or helps the player act on what they see.
[Activity first](../ga-game-design/references/activity-first.md)

For a template slice, start with the [cast and dialogue kit](line-sets/README.md). It has named
casts, mood-based reactions and playable exchanges for Corner Bakery, Trail Rescue and Light the
Park. Read the lines over the action in both locales before writing more.

## 1. Build the world from the rules

For every rule in `knowledge.json`, write one **world law** row (method and worked example in
`references/worldbuilding.md`):

`rule | world law (in-fiction wording) | who enforces or embodies it | how it is seen | what ignoring it costs, in the world`

- The law is *true inside the fiction exactly as far as the rule's `boundary` allows*. A
  `simplified` rule gets a world where the simplification holds. Document fictionalised or
  contested claims in the design and credits as appropriate. Characters can disagree through
  what they do and what it costs them.
- Every skill rule must be visible before it is tested (a queue, a crack, a ledger), and its
  violation must have a consequence the world shows, not a narrator explains.
- Prefer a lightly fictional setting at an "allegorical distance" from the real one (a town
  bank, not a named real bank) when real institutions, nations or living people would carry
  political or legal weight (`references/accuracy-and-culture.md`).

## 2. Premise, role, stakes

One sentence each, in `narrative.md`:
- **Premise**: *In [place, time], [pressure] threatens [what matters]; the rules of [domain]
  decide whether it survives.*
- **Role**: who the player is, with **authority over the variables the rules govern** (the
  banker sets the reserve; the clerk who only watches is the wrong role).
- **Stakes**: personal (a face the player knows) + systemic (the town, the river) + a clock.
  Stakes are shown in the first screen, not explained.

## 3. Cast

Start with three to five named characters. Give each a **want** they could say aloud, a **need**
(what would actually help), a **flaw** or habit in the way, a job in play and a verbal tic.
A tic can be a rhythm or a way of addressing people. Try a waiting line and a failure line with
the names covered. The reader should still hear who is speaking. Give one person a motive that
expresses the main misconception. Show what the shortcut buys them and what it costs.
A short bark can express their intent when the scene needs it. Silhouette, palette and name must read the role at a glance
(TF2's classes were validated in pure silhouette). Rules and examples:
`references/characters.md`.

### Characters in play

Write what each person is trying to get done, which world object they use, what makes them
leave their usual route, and how they react when another character gets in the way or helps.
Record where they look, which pose answers the event, and what they will say if a short line
adds intent, urgency or personality. Use the character's current knowledge and commitments
when writing the line. Stage a small exchange between NPCs and a player exchange where the
player can act on what they hear. Show the reply in that character's movement or later
choice so the conversation has a place in play.

Keep a scene's facts, what each person knows, and what the player has encountered explicit
in the writer's notes. A line can reveal a character's mistake through its immediate cost
in the scene. Put the outcome in the rules and the performance in the view. Keep exchanges
skippable, and use [the life kit](../ga-build/kit/life/README.md) for anchored portrait
bubbles, quick barks and a spoken turn from the addressee.

### Dialogue production

Start with what each speaker wants the other person to do. Put the conflict on a prop,
deadline or action the player can see. Give the character who voices the misconception
a credible reason to risk it, then let the world show the result. Give each response the
speaker's own rhythm. Let a look, gesture or withheld reply carry the subtext. If the
player can choose a response, give it a real cost, commitment or next move.

For a short exchange, start with a request and a reply, let an existing world action resolve it,
then write one reaction for each materially different outcome. Return to normal play after the
reaction. Keep a promise, changed relationship or prop assignment only when a later scene uses it.
Keep the key, speaker and addressee stable across locales. Save Ink for dialogue whose choices
need their own actions or recurring story state. Use the same compiled script in the browser and
headless rules when Ink drives those choices. Render through a world-anchored bubble
with an expression and subtitle per line. Cast the speaking roles in each supported
locale and audition one exchange in the scene before producing the whole script.
[Dialogue production](references/dialogue-production.md) covers the scene pass, format,
rules integration, casting sheet and verification.

## 4. Environmental storytelling

The world records what the player did. For each knowledge consequence, design a before/after
state of the environment (shelves empty, queue reaches the door, cracked levee) drawn from the
game state, plus small "what happened here" vignettes that let players see a rule at work before they act under pressure. Method (Carson's cause-and-effect vignettes, Jenkins' four kinds, Smith & Worch):
`references/environmental-storytelling.md`.

## 5. Ludonarrative consonance

The design essay named the failure mode "ludonarrative dissonance" (2007): the rules reward one
thing while the story asks for another. Aim for **consonance**: what the mechanics reward is
what the story honours, and what the misconception does in play is what the story grieves.
Check every `K:violate`-tagged action: does any text, reward or animation praise it? Does any
`K:follow` action get mocked or punished by the narration? Either is a defect. Test table in
`references/worldbuilding.md#consonance-audit`.

## 6. Words on screen

Write less than you think. Players scan (Nielsen: 79 % of web users scanned rather than read
word by word); adults read English silently at about 238 words per minute (Brysbaert 2019) and
Chinese at about 260 words per minute, i.e. roughly 390 characters, per Brysbaert's 1.5
characters-per-word conversion. Budgets (derivations in `references/writing-for-games.md`):

| Text | Chinese | English | Rule |
|---|---|---|---|
| Bark / toast / ticker | ≤ 16 characters, 1 line | ≤ 40 characters, 1 line | readable in under 2 s |
| Consequence line ("why that happened") | ≤ 40 characters | ≤ 25 words | world cause + rule + lever |
| Beat intro card | ≤ 60 characters | ≤ 40 words | about 10 s; dismissed by the player |
| Text before the first action | ≤ 40 characters | ≤ 25 words | the player acts within 30 s |
| Button / verb label | 2–6 characters | 1–3 words, verb first | names the action, not the outcome |
| Auto-dismissing text | shown ≥ max(1.5 s, n ÷ 6 characters per second) | ≥ max(1.5 s, words ÷ 3.3 words per second) | or player-paced (preferred) |

Barks are short contextual lines. Choose the most specific rule that matches the current game state. Give each voice a reaction to success, a setback, waiting and
danger. The first two follow the outcome, waiting fits a lull, and danger names something the
player can already see. Use one speaker at a time. Give a specific reaction room to land before
the same person speaks again. Let silence carry the next instance if it has nothing to add.
Write UI copy in the player's role voice for the world and in
plain, consistent words for controls. A collection can preserve caught fish, found evidence or
working designs through the objects the player earned. Keep glossary and lesson popups out of play.
Use matching stable keys in `game/i18n/zh-CN.json` and `game/i18n/en.json` for every displayed or
spoken line, caption, goal, status and accessible name. Review each locale as voiced dialogue and
laid-out UI, including the transitions, results and retry. Declare the locale block in `ga.json`. Chinese style (full-width punctuation, half-width digits, spacing
with Latin text, no stacked `！！`, `……` and `——` take two character widths and never break):
`references/chinese-ui-copy.md`.

### Name the activity in the player's words

The main title says what the player does and what they do it with. “Guide a Cargo Boat Through
a Canal” / “开闸送货船” sets up the job. The subtitle can set the mood in a few words. Use the
same names on the title, the goal, the objects and the controls. Prefer a physical verb and its
object for a control (“Raise the gate” / “升起水闸”). Use an observable result for the goal
(“Get the cargo boat past the gate” / “让货船通过水闸”).

Use at most three invented or specialist terms per game. To introduce one, show the object
doing its job and name it in a short line beside it. Let the player use it before asking them
to remember its name. Declare those terms in `ga.json.copy.terms` as an array per locale. The
rendered introduction lives on a `[data-ga-world-object][data-ga-introduces="<localized term>"]`
element and includes the name in visible text. Check the title, controls, goals, warnings and
result lines with people who have never heard the project's vocabulary.

Add top-level `title` and `subtitle` strings to each locale table. Display both on the opening
scene with `data-ga-copy="title"` and `data-ga-copy="subtitle"`. Run
`npx ga validate <dir> --only copy` to check both locales for length, reading difficulty, known or
declared jargon and early uses before their introduction. The automated vocabulary is finite.
Read both opening scenes aloud and check actual comprehension in the
[first-look test](../ga-ux-flow/references/onboarding.md#first-look-test).

### Say what is happening in the HUD banner

Write **who or what + what is happening or just changed**, with a world object or person the
player recognizes. “The park lamp lights up.” / “园路上的灯亮了。” ties the banner to something
visible. When a result needs a reason, put it next to the affected thing. “Wire failed at a red
joint.” / “红接点没通过测试。” Use the state that produced the event. For example, when an order
advances the queue, use the finished customer's name from before the action. Keep the banner
short enough to read at a glance and give safety-critical cues their own clear wording.

## 7. Readable failure and recovery

Show the event and its cause at the affected object as it happens. If a short line helps the
player choose a next action, name the lever they controlled in the world's terms. Stage the
two or three decisive moments on the result screen from actual state. Give the player a short
path back to a meaningful decision. See `references/failure-and-endings.md`.

## 8. Endings that reflect actual choices

Endings are **computed from tracked state** (rule-following counts, key decisions, who was
helped), never from a single last choice. Write an ending matrix plus per-variable epilogue
lines so the epilogue lists what *this* player did. A win reached by luck while repeatedly
acting out the misconception must not read as wisdom. Same reference file.

## 9. Accuracy and cultural care

Every factual sentence in the game traces to a `knowledge.json` source or is marked fiction.
Record simplifications and corrections in the design and make source notes accessible in the credits. Check names, symbols,
maps, religion, history and ethnicity against Kate Edwards' culturalization risk areas; no
stereotyped villains; dialect and humour reviewed by a native reader of the target language.
`references/accuracy-and-culture.md`.

## 10. Review

Use the [Narrative Designer & Writer pass](references/checklist.md#narrative-designer--writer-pass)
over a playable scene in both locales. Run `references/checklist.md` and the
automatable text checks: `node harness/skills/ga-narrative/probe/text-audit.mjs games/<id>` measures
T1 per-block budget, T2 text per screen, T3 auto-dismiss timing against the reading budget and
T4 Chinese punctuation lint in a headless browser. On the bank-run prototype (since archived) it reported T1 FAIL (end
recap blocks of 79 and 67 Han characters), T2 WARN (533 on the end screen), T3 and T4 PASS.
The short version of the review, all must be yes:

1. Each world law is a knowledge rule; the ablation test applies to the story too.
2. The player's role controls the rule variables; stakes are visible in the first screen.
3. A character embodies the tempting shortcut and the world shows its cost.
4. No text praises a `K:violate` action; no text mocks a `K:follow` one.
5. Every screen is within its reading budget; nothing important auto-dismisses faster than
   the budget; all narrative can be replayed.
6. Every loss shows its world cause and lever within one second of happening.
7. The ending names what this player actually did.
8. Every factual claim is sourced, and the copy has been reviewed in both required locales.

## Anti-patterns

Lore dumps before play; a narrator explaining the rule the mechanics should show; a quiz in
costume; "Wrong!" or a buzzer on failure; ending chosen by the last click; villains who are the
misconception's straw man; real banks, parties or ethnic groups as villains; names that
don't fit the setting; every character speaking in the same voice; text baked into images;
English punctuation in Chinese copy; tickers that vanish before they can be read
(the archived bank-run prototype had a 49-character `say()` line on a ticker that starts fading after 5 s;
6 characters per second needs about 8 s).

## Sources

Full list with what each supports at the end of each reference. Key: the design essay,
"Ludonarrative Dissonance in Bioshock", Click Nothing, 2007-10-07; the environmental storytelling essay, "Environmental
Storytelling", 2000-03-01; the spatial narrative essay, "Game Design as Narrative
Architecture" (in *First Person*, the academic publisher 2004); Harvey Smith & Matthias Worch, "What Happened
Here? Environmental Storytelling", GDC 2010; Mitchell, Francke & Eng, character silhouette study, 2007; Elan Ruskin, "AI-driven Dynamic Dialog through Fuzzy Pattern Matching",
GDC 2012; Marc Brysbaert, "How many words do we read per
minute?", *the language research journal* 109, 2019; Jakob Nielsen, "How Users Read on the
Web", 1997; timed-caption style guidance (English USA, Simplified Chinese); game-platform
Accessibility Guideline 104; game accessibility guidance; web standards documentation web accessibility standard version 2.2.1; GB/T
15834-2011 §5 (via web standards documentation translation); sparanoid, Chinese Copywriting Guidelines; Kate Edwards,
"Culturalization: the cited article on culturalization", *TRANS*, 2011;
Robert McKee, *Story* (1997); Jesper Juul, *the study of failure in games* (the academic publisher 2013).
