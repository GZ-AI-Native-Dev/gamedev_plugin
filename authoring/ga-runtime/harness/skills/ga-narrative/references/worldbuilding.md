# Worldbuilding from the knowledge rules

## The principle

A game world is a set of laws the player can learn by acting. In Game-Anything those laws are
the knowledge rules. The fiction supplies *why the law holds here*, *who lives by it*, and
*what it looks like when someone breaks it*. If you can delete the domain and keep the story,
the story is decoration; if you can delete the story and keep the learning, the story is not
pulling its weight either. Both are revised, not shipped.

The environmental storytelling essay's rule from theme-park design applies directly: build a single set of world rules
first, make every texture, sound and layout follow them, and never break them, because players
feel cheated when the world contradicts itself (Carson 2000). Here, "never break them" means
the fiction never lets the player escape a knowledge rule through a story exception
(a miracle donor, a lucky inspector) unless that exception is itself part of the knowledge.

## Method

1. **Copy the rules.** Paste each rule's `statement`, `misconception` and `boundary` from
   `design/knowledge.json`.
2. **Translate each rule into a world law**, one sentence, in the voice of someone who lives
   there. Keep the causal structure; change only the nouns.
3. **Give the law a body.** Who enforces it, who suffers from it, who profits from ignoring it,
   and which object on screen carries it (a vault, a queue, a ledger, a levee gauge).
4. **Show the cost.** What the world visibly does when the law is broken, matching the
   "feedback" column of the knowledge → mechanic table in `design/design.md`.
5. **Respect the boundary.** The world law is exactly as true as the rule:
   - `exact`: state it plainly.
   - `simplified`: make the simplification a property of the setting (one town, one vault, no
     securities market) so it is true *here*; name what was dropped in the end note.
   - `fictionalised`: the world bends it on purpose; declare the bend in the end note and never
     in a way that would teach the wrong real-world rule.
   - `contested`: put the disagreement in two characters' mouths and let play show trade-offs;
     never let the narrator pick a side the sources do not.
6. **Order.** Laws appear in the world in the `dependsOn` order: a law is visible (taught)
   before a beat tests it.

## Worked example: the bank-run prototype (illustrative, since archived)

| Rule | World law (in-fiction) | Embodied by | Seen as | Cost when broken |
|---|---|---|---|---|
| K1 liquidity ≠ solvency | "Only coins in the vault pay people at the counter; a loan is a promise, not cash." | the vault, the teller | coin stack height in the vault; coins flying out on each loan | a depositor at the counter is told "come back tomorrow"; the crowd sees it |
| K2 price by risk | "A borrower who offers more interest is usually telling you something about the risk." | borrowers with visible clues (job, collateral) | clue icons and their history | the ledger card turns red at maturity and only part is recovered |
| K3 the spread | "Every coin we pay savers comes out of what borrowers pay us." | the deposit-rate dial; the night ledger | nightly interest flows in both directions | capital shrinks every night even as the queue of savers grows |
| K4 lender of last resort | "When everyone wants their money at once, paying calmly is what stops the panic." | the central-bank phone; the crowd outside | crowd size outside the window | closing the doors grows the crowd; paying shrinks it |

The boundary notes become the end note: "In this town the only liquid asset is vault cash; real
banks also hold securities and follow liquidity rules such as Basel III."

## Premise, role, stakes: formulas and tests

- **Premise**: *In [place, time], [pressure] threatens [what matters]; the rules of [domain]
  decide whether it survives.* Test: the premise names the pressure that the hardest rule
  answers.
- **Role**: the player's job title must own the decision variables of the skill rules. Test:
  for each skill rule, the role can plausibly make the decision in the mechanic table.
- **Stakes**: three layers on the first screen: a face (someone the player will disappoint or
  save), a system (the town, the river, the company), a clock (days, turns, a season). Test: a
  screenshot of the first screen shows all three without any paragraph of text.

## Allegorical distance

Fiction close to a real place, party or company invites real-world readings and legal or
political risk; fiction far from it can stop transferring to reality. Choose the distance per
rule: the *mechanism* stays real (reserves, risk, panic), the *names, flags and logos* are
invented. Record the choice in `narrative.md`. (The phrase "allegorical distance" is attributed
to Kate Edwards in interviews; the article read for this skill does not use it, so treat the
attribution as unverified.)

## Consonance audit

Hocking's 2007 critique of BioShock: the mechanics rewarded self-interest (harvesting yields the
most resource) while the story asked the player to help others, and because the story forced
the choice, the two "contracts" clashed (Hocking 2007). The opposite, where mechanics reinforce
the narrative, is commonly called ludonarrative consonance or harmony (Wikipedia, article on
the term). Run this audit on the design and again on the build:

| Question | How to check | Defect if |
|---|---|---|
| Does any text, sound, animation or score praise an action tagged `K:violate`? | list strings and effects fired after each violate-tagged action in a seeded run | any celebration, "Great!", coins rain, upbeat stinger |
| Does the story punish or mock `K:follow`? | same, for follow-tagged actions | sarcasm, a character scolding the right move without consequence |
| Does the story demand an action the rules punish (or forbid one they reward)? | read every objective line against the mechanic table | the objective conflicts with the rule |
| Do the stakes the story names actually move with the rule variables? | for each named stake, find the state variable that drives it | a stake no variable touches |
| Does the character arc follow the player's choices? | a tempting shortcut early and later consequences that change behaviour | the plot resolves without the player facing the decision |

## Sources

- the design essay, "Ludonarrative Dissonance in Bioshock", *Click Nothing*, 2007-10-07,
  clicknothing.com/2007/10/07/ludonarrative-d/ (opened; summary in own words).
- Wikipedia, "Ludonarrative dissonance" (coinage, date; "consistency, consonance or harmony"
  as the opposite term).
- the environmental storytelling essay, "Environmental Storytelling: Creating Immersive 3D Worlds Using Lessons Learned
  from the Theme Park Industry", 2000-03-01.
- Kate Edwards, "Culturalization: the cited article on culturalization",
  *TRANS. Revista de Traductología*, 2011 (revistas.uma.es).
- The bank-run prototype's `design/knowledge.json` (rules K1–K4, boundaries and sources; archived outside this repo).
