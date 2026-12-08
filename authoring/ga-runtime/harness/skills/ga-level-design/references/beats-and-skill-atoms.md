# Beats and skill atoms

How to turn the knowledge map into an ordered sequence of beats that teaches by play.

## 1. Skill atoms: the unit of learning

A *skill atom* is one learning loop: the player
**acts**, the game **simulates** the result, the game shows **feedback**, and the player updates
a **mental model** of how the world works. Once the model is right and the player can apply it
without effort, the atom is *mastered*, and repeating it stops being interesting. Atoms form a
directed graph, the *skill chain*: you cannot learn "time the loan so cash covers Friday's
withdrawals" until you have learned "approving a loan takes cash out of the vault".

How we use it:

| Knowledge map | Skill-atom view |
|---------------|-----------------|
| rule `K` (skill) | 1–3 atoms: the basic use, the use under pressure, the use combined with another rule |
| `misconception` of `K` | the wrong model the player brings. The atom must let the player act on it and see it fail |
| `dependsOn` | edges of the skill chain |
| controls, UI verbs, resources | atoms too: "drag a piece", "read the vault meter" |
| `newConcepts` in a beat | the atoms that first appear in that beat |

Write the chain as a small table in `design.md`:

```
atom            | action                | world answers              | feedback seen             | model learned           | needs
A1 serve        | click the customer    | coins move in or out       | vault stack grows/shrinks | the vault is the cash   | -
A2 lend         | approve a loan        | coins leave, a card appears| vault drops, loan board   | lending uses cash       | A1
A3 reserve (K1) | keep vault ≥ line     | tomorrow's withdrawals paid| queue served / blocked    | liquidity ≠ solvency    | A1 A2
```

An atom with no visible feedback cell cannot be learned. Fix the feedback first, because no beat
order can rescue it.

## 2. Beat kinds and what each one is for

| kind | job | new concepts | misconception | stakes | typical intendedDifficulty |
|------|-----|--------------|---------------|--------|----------------------------|
| `teach` | show one atom in isolation and let the player find it by doing | 1 (≤ 2) | present and cheap to try, so failing teaches | low: failure costs seconds | 1–2 |
| `practise` | repetition with variation until the atom is automatic | 0–1 (a variation) | present, mildly costly | medium | 2–3 |
| `test` | the atom under pressure, with no help | 0 | tempting: it looks better in the short run | real | 3–4 |
| `twist` | the atom combines with another rule, or the familiar situation turns around | 0–1 (the twist itself) | an old correct habit becomes the trap | real | 3–4 |
| `rest` | release after a peak; consolidate; show the payoff; quietly foreshadow the next idea | 0 (may *preview* one) | absent or harmless | low | 1–2 |
| `climax` | every skill rule at once, at the session's highest stakes | 0 | all misconceptions available | highest | 4–5 |

Rules of thumb (ours, from the sources below; calibrate per game):

- **One idea at a time.** Open each new skill with a simple puzzle, give room to practise and combine it, and raise
  difficulty until the next skill arrives. Lower the pressure when you introduce that new skill.
  The gate allows two new concepts because a control and the rule it carries
  sometimes have to arrive together (for example "dial" and "deposit cost").
- **Teach by contrast, not by instruction.** In a teach beat the wrong option exists, and
  trying it costs little and shows why it fails. A teach beat without the misconception option
  only teaches a button.
- **Practise needs variation, not repetition.** Change one surface feature at a time (amount,
  position, timing, which customer) so the player generalises the rule instead of memorising a
  setting.
- **Test means the player is alone.** No hint, no new concept. Make the misconception
  attractive in the short term: a myopic (1-step greedy) policy should pick the `K:violate`
  action when it is offered. See the temptation metric in `levels-json-and-gates.md`.
- **Twist builds on mastery.** Reuse an atom the player already owns, in a situation where the
  habit it formed is wrong, or where two rules pull in opposite directions.
- **Rest is part of the design.** It is where the player notices what they learned. Show the
  payoff (the healthy vault, the calm queue), and drop a hint of what comes next.

## 3. Kishōtenketsu inside a beat group

Build a level around one mechanic in four movements. The mechanic is
**introduced** safely, **developed** so the player grows the skill, **twisted** so the player
sees it differently, and finally **concluded** with a test or flourish that uses everything.
The structure comes from the four-part *ki-shō-ten-ketsu* form of East Asian poetry and comics.
The key idea is that the surprise comes from the twist, not from conflict escalation alone.

Map it onto our beat kinds for each rule, or for each group of 3–5 beats:

| Kishōtenketsu | Our beats |
|---------------|-----------|
| ki (introduce) | `teach` |
| shō (develop) | `practise` |
| ten (twist) | `twist` (or a `test` that reframes) |
| ketsu (conclude) | `test`, or the `climax` for the last group |

A whole 15–20 minute game is then 2–4 such groups in a row, separated by `rest` beats, with the
final group's conclusion as the `climax`. Inside one beat the same four movements can still
shape the moment-to-moment content (the first customer is easy, the third is the variation).

## 4. From `dependsOn` to beat order

1. Topologically sort the skill rules by `dependsOn`. Break ties by putting first the rule whose
   misconception is easiest to show.
2. For each rule in that order, place a `teach` beat. A rule with no dependents and a simple
   atom may be taught inside a `practise` beat of an earlier rule as its one new concept.
3. Interleave: after a rule's teach and practise, start teaching the next rule before testing the
   first one. Spaced, mixed practice keeps earlier rules alive. A beat may exercise several
   `rules` while introducing only one new concept.
4. Place the first `test` of a rule at least one beat after its teach beat. Place a `twist` only
   after both rules it combines have been practised.
5. Add a `rest` after every peak with intendedDifficulty ≥ 4, except the final climax, which
   ends the game.
6. Put the `climax` last or second to last (a short coda or recap may follow as `rest`).
7. Check: every skill rule appears in ≥ 2 beats and in at least one of test, twist or climax.
   Fact rules (`kind: "fact"`) may appear once, inside the beat where they matter.

Validity conditions (the structural part of the gates):

- For every rule `K` and every beat `b` that lists `K`, each rule in `K.dependsOn` appears in
  some beat at or before `b`.
- The first beat that lists `K` has `kind` `teach` or `practise`.
- No beat lists more than 2 `newConcepts`. Each concept string is introduced only once in the
  whole plan.

## 5. Naming new concepts

`newConcepts` are short noun phrases a player would use: "deposit-rate dial", "borrower
clues", "central bank window". Count as separate concepts: a control, a resource or meter, an
entity type with its own behaviour, a rule of the world, a win/lose condition. Do not count:
cosmetic variants, a larger number of something already known, flavour text.

If a beat needs three new concepts, split it. Two beats of 60 seconds that each introduce one
concept play better than one 2-minute beat that introduces three.
