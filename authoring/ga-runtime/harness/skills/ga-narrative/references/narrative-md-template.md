# `design/narrative.md` format

Written after `design/concept.md`, before the build; updated when strings change. Sections in
this order. Tables keep these first columns so the proposed doc lints can parse them.

````markdown
# Narrative — <game title>

## Premise, role, stakes
- **Premise:** In <place, time>, <pressure> threatens <what matters>; the rules of <domain> decide whether it survives.
- **Role:** <who the player is>; controls <the variables the skill rules govern>.
- **Stakes:** face <who> · system <what> · clock <how long>. First screen shows all three: <how>.
- **Allegorical distance:** <real mechanism, invented names/places; why this distance>.

## World laws
| Rule | World law | Embodied by | Seen as | Cost when broken | Boundary handling |
|---|---|---|---|---|---|
| K1 | "Only coins in the vault pay people at the counter." | vault, teller | coin stack | depositor sent home, crowd sees | simplified: only vault cash is liquid in this town |

## Cast
| Name | Function | Want | Need | Flaw | Silhouette / prop | Voice (3 lines: greet / success / failure) |
|---|---|---|---|---|---|---|
| 李木 (Li Mu) | voice of K1 misconception | lend every idle coin | a safe reserve | believes idle coins are waste | tall, narrow, ledger under arm | 「金库堆这么多，太浪费了。」/「看，利息进来了！」/「……是我算错了。」 |

## Environment
| State variable | World signal | Before / after shots | Vignette (prior consequence) |
|---|---|---|---|
| vault | stack height, door light | s-vault-full / s-vault-thin | boarded-up bank across the river (K1) |

## Script
### First screen (≤ 40 characters before the first action)
### Beats
| Beat | Intro card (≤ 60 characters / 40 words) | Barks | Consequence lines |
|---|---|---|---|
### Barks
| Id | Who | Condition | Text | Cooldown / once |
|---|---|---|---|---|
### Consequence lines
| Event | Text (what → why → lever) | Length |
|---|---|---|
### Playable exchanges
| Knot / trigger | Speaker wants and what they leave unsaid | World cue | Action IDs and state consequences | Later witness |
|---|---|---|---|---|

Record the cast's allowed expressions and voice profiles in
`game/data/dialogue-casting.json`. Link the localized cue sheet and the branch playtest.
See [dialogue production](dialogue-production.md).

## Failure and endings
- **Tracked variables:** <list with state paths>
- **Ending matrix:** won/lost × followed/violated, one line each.
- **Epilogue lines:** per variable, 2–3 threshold variants.
- **Recap:** which decisive moments are shown and how they are chosen.

## Consonance audit
| Action tag | Text / sound / animation fired | Praises or punishes? | OK |
|---|---|---|---|

## Claims and end note
| Claim in game | Rule | Source | Boundary | End-note line |
|---|---|---|---|---|

## Glossary (one term per concept)
| Concept | 中文 | English | Never use |
|---|---|---|---|
| liquid reserve | 金库 | vault | 保险库, safe |

## Culture and review
- Risks considered (religion, history, ethnicity, maps, real entities, colours/numbers): <notes, rationale for anything kept>.
- Native reader review: <who, date, findings>.

## Verification
<paste `text-audit.mjs` output with date and command>
````

## What a reviewer looks for

- World laws map one-to-one onto skill rules; no law without a rule, no skill rule without a law.
- The voice of the misconception exists, is sympathetic, and is right about something.
- Every consequence line has the three parts and fits its budget (lengths filled in).
- The ending matrix has four non-empty cells and the epilogue reads state, not a script.
- Claims table covers every factual sentence; the end note lists every simplification.
