# What every Game-Anything game must be

These rules hold for every package, whatever the domain, genre, engine or host. Stage skills
explain how; this page says what. Where another file disagrees, this page wins.

## The game
1. **A real game, never a learning game.** Any commercial genre: tactics, roguelike, RPG, builder,
   card battler, rhythm, deduction, sandbox and more. No lesson screens, glossary pop-ups, quizzes or
   edu-app UI inside the game. Teaching through play, coach hints and rulings is fine.
2. **Deciding rules are implemented faithfully.** Record the source, conditions and accuracy
   boundary for each rule that changes a result. For a real domain, use governing sources. For
   external or fictional rules, use the author's versioned specification and test its constraints
   in ordinary and boundary cases. Run the same seed and actions after changing one rule and
   check the expected difference. Use the term domain for the system of rules.
3. **Activity first.** Find what people already enjoy doing with the domain and make that the game
   ([activity first](../../ga-game-design/references/activity-first.md)): fish → a fishing game.
   A small domain makes a small game of that activity; a whole field makes a big-genre game built
   in milestones (vertical slice first, then content).
4. **A hook, and fun to watch.** Every concept has an unusual angle, one surprising rule a player
   can say in a sentence, and a big moment a viewer over the shoulder can follow, guess and shout
   at. No misleading tricks. Method: [hooks](../../ga-game-design/references/hooks.md).
5. **It looks like a game.** Give play a coherent space with legible actions and consequences.
   A character-led scene uses expressive cast and staging. A diagram, dialogue or sound-led
   game uses the signals that carry its decisions. Code-drawn art
   plus open-licence assets is the default; image, video or music generation is optional and no
   step may require it. Looks code reaches well: [code-art recipes](../../ga-art-direction/references/code-art-recipes.md).
   Visible motion at rest and after input; honour reduced motion.
6. **The setting follows the owner's activity and premise.** For the house catalogue, default
   to familiar inland places unless the owner chooses a waterfront, port or storm setting.
7. **Original.** Use familiar genre conventions and create the game's own title, characters, art,
   music, interface, levels and dialogue from its activity and rules. Describe a comparison by
   genre and mechanism in published design and review notes. In genre lessons and style-pack
   guidance, a separate reference line may identify a game's specific effect or system after a
   complete description of our design. Release original or licensed media and keep unlicensed
   comparison frames in local review.
8. **Opens and plays in a browser** in the locales declared in `ga.json.i18n`. If the declaration is absent,
   the entry language or sole locale table supplies one locale. Test the declared platforms and orientation. Review the locale tables and layouts for each shipped language, including
   any additional languages required by the release channel.

## The environment
9. **Agent support is on by default.** Set `claims.agents` to `false` to opt out. With agent support, make play headless and deterministic. The same seed and
   actions give the same outcome in browser and runner. Supply observations that do not leak the answer;
   legal actions; reward and terminal verifier; difficulty tiers in a window just beyond current
   ability; train and held-out seed splits; random and informed baselines; a run card naming the
   capability it trains. Long-horizon tasks are the valuable ones. Accept the environment's quality;
   do not require proof that an agent improved.
10. **Playable for people.** Aim for the engagement of a commercial game. With agent support,
    also give agents a useful sandbox to iterate in.

## Acceptance
11. **Few, player-facing checks.** Opens and plays; a newcomer understands it; it looks good in
    its chosen style; fun and fair (informed play beats random, difficulty ramps); the recorded rules
    decide outcomes; reproducible and trainable. Everything else is an internal diagnostic.
12. **Evidence for a learning claim.** Rule fidelity applies unless `claims.knowledge` is explicitly false. The portfolio requires both claims. A claim
    that players learn a decision also needs measured play from the same player on their first
    and fifth runs, knowledge ablation by randomizing the deciding rules, and a short transfer
    assessment after play. Keep the assessment outside the game. Record fidelity and learning
    evidence separately in the same ground-truth report.
13. **Judge by playing.** A person plays a reference and then the game before judging. Describe
    the comparison by genre, mechanic and play moment in public notes. Give playability the most
    weight and use the lowest grade to determine the release floor. Keep the player's observations
    with the automatic check results.
14. **Acceptance is a session, not one shot.** One clarify message with recommended defaults; every
    answer lands in `requirements.json`; a vertical slice; two or three feedback rounds; the person
    who asked gets a playable link and their exact words are kept with each round.
15. **Every visible change is looked at.** Screens that changed are reviewed side by side with the
    reference before they count as done; "gates pass" never substitutes. Keep QA screenshots and
    recordings local; commit only light public media.
