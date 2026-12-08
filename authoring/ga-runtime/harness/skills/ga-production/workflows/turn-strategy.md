# Turn-based tactics

Start with one readable board where movement, reach and order change the result. Telegraph
intent through facing, landmarks or silhouettes, and preview the consequence of a move near
the affected tile.

In `design/strategy.md`, **Turn order and visibility** defines activation, reveal and
resolution. **AI notes** gives priorities, legal information and decision traces.
**Counterplay and first-turn bias** specifies at least two unit roles, responses and a mirrored
scenario. A unit roster with attack ratings alone is too thin.

Author `design/units.json` with costs, moves, ranges and roster-linked counters. Test the same
encounter from each side, including ties and blocked movement. Add unit and scenario packs
under stable IDs and rerun a baseline match when the roster changes.

For an auto-battler, the player turn covers the draft and formation. Record the deterministic
resolution trace of that formation and the rival's priorities. Then mirror the encounter and
test what a changed formation or purchase does to the result.
