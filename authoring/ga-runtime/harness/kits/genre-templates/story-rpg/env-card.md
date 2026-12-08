# Story RPG environment

Train a party to make commitments that change later access, read rival intent and recover quorum
before a decisive vote. This is one player in a turn-based episode. The final ruling is authoritative.

- Actions `read`, `witness`, `escort`, `evidence`, `assure`, `bargain`, `vote`, `recall`, and `wait`.
  The phase and attendance control which are legal. Waiting during a vote lets the chair decide on the current tally.
- The view includes the current chapter, public concern, commitment, vote counts, attendance and prior rulings.
  Future concerns and the PRNG are private. Unrevealed concerns can change without affecting the public view.
- Correct debate replies earn +0.08; a missed reply earns −0.04; a recall earns +0.10. Early rulings pay
  +0.25 or −0.25. The last ruling pays +1 or −1. Reading and choosing a commitment pay zero.
- The terminal verifier independently reapplies the last charter's threshold to its recorded attendance and tally.
  Its score counts the passed motions; a win requires passing the third motion.
- Three difficulty settings change initial opposition and what an unanswered appeal does. Train seeds are
  100000–199999, held-out 400000–499999, showcase 700000–709999. Task generation does not branch on split labels.
- The informed baseline matches the visible concern to a party specialist, and recalls delegates if needed.
  The random policy chooses uniformly from the legal IDs.

```sh
node harness/cli/ga.mjs arena harness/kits/genre-templates/story-rpg --split heldout --n 8
node --test harness/kits/genre-templates/story-rpg/rules.test.mjs
```
