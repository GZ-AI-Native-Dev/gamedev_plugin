# Accuracy and cultural care

## Accuracy: every sentence is either sourced or declared fiction

1. **Trace**: each factual statement in the game (a character's explanation, a headline, the end
   note) maps to a rule id in `design/knowledge.json` and its `source`. Keep the mapping in
   `narrative.md` (the "Claims" table).
2. **Boundary carried into fiction**: the rule's `boundary` decides how the text may speak:
   `exact` may be stated as true in general; `simplified` is stated as true *here* ("in this
   town…"); `fictionalised` only as part of the fiction; `contested` only through characters
   who disagree, never through the narrator.
3. **End note** ("In this game … / In reality …"): one line per simplified or fictionalised
   rule, with the source. Reachable from the end screen and the menu; optional to read.
4. **No invented statistics**, dates, quotes or institutions presented as real. A fictional
   central bank has a fictional name.
5. **Jurisdiction and date** for law and finance (as `ga-domain` requires) also bound
   the fiction: a story set in a place where the rule does not apply is a defect.
6. **Characters may be wrong** (the voice of the misconception) but the game must show them
   wrong through consequences, and the end note must not leave the misconception standing.
7. **Independent check**: the `ga-review` session's `accuracy` audit reads the strings, not only
   the rules.

## Cultural care

Kate Edwards distinguishes localisation (translation late in development) from
**culturalization**: reviewing a game's content choices for global and local reception from the
concept stage onward. Her risk areas, with examples from shipped games, are religious and sacred
content, historical sensitivity, ethnic and intercultural stereotyping, and geopolitical claims
over maps, borders and territory. She notes backlash often comes from non-players (parents,
officials, clergy) who meet the content without its game context, and that a documented
rationale for keeping sensitive content is more persuasive than appeals to free expression
(Edwards 2011).

Checklist for each game:

| Area | Ask | Default |
|---|---|---|
| Religion and the sacred | Any sacred text, symbol, music or place used as decoration or in a joke? | Do not use. |
| History | Does a real atrocity, war or disaster appear? Is a side made a villain? | Fictionalise the event or treat it with sources and care; no villainised real groups. |
| Ethnicity and stereotype | Do traits, accents, clothes or names map villainy, greed or stupidity onto a group? Does the voice of the misconception belong to a marked group? | Spread roles across the cast; misconceptions are human, not ethnic. |
| Maps and borders | Any real map, border, flag or disputed name? | Avoid real maps; invented geography. If unavoidable, follow the target market's official usage and document it. |
| Living people and real organisations | Any real person, company, bank, party, brand? | Invent them. |
| Gestures, colours, numbers | Do colour codes (red = loss in the West, red = gain in Chinese stock tickers) or numbers (4, 13) carry unintended meaning for the audience? | Pick per audience; pair colour with shape or text. |
| Age and audience | Is the content right for the intended audience in `brief.md`? | Match the stated age and audience; no gore, no gambling framing for minors. |

Process: note risks in `narrative.md`; for anything kept, write the rationale; have a native
reader of the target language and culture review the copy before release (record who and when).

The red-for-rising convention in Chinese stock displays is a widely held design caution, not
verified against a source here; cite one if the game relies on it.

## Sources

- Kate Edwards, "Culturalization: the cited article on culturalization",
  *TRANS. Revista de Traductología*, 2011 (revistas.uma.es; article read: culturalization vs
  localization, four risk areas with examples, unintended audiences, documented rationale).
- `harness/skills/ga-domain/SKILL.md` (boundary values; jurisdiction and date for law and
  finance) and `harness/skills/ga-review/SKILL.md` (accuracy audit).
