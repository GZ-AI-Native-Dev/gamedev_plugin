# Card battler

Design a board with inhabiting actors and a world result for each card or ability. Prototype
a full draw, play, resolve and counter cycle with visible opponent intent.

In `design/duel.md`, **Zones and order** gives exact resolution order including ties and
empty piles. **Power budget** explains costs and opportunity costs. **Draw and counterplay**
links the starting pool to credible responses and shuffle behaviour. A deck of themed
fact cards is too thin.

Author `design/deck-list.json` with actual world verbs, effects and counters. Play a seeded
poor draw and a good draw, then verify that the game still presents different meaningful
responses. Add deck and enemy packs as data and check the starting pool after additions.
