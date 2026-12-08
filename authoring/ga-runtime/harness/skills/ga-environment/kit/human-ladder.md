# Human ladder and champion replay

Copy `human-ladder.js` into the game's browser directory and import it as an ES module.
The game supplies its own kernel, locale tables and world rendering. The Corner Market
fixture uses the same policy and rules in the verification browser and Node.

## Publish a showcase ladder

Produce the file with `ga arena <package> --split showcase --ladder <new-file>`.
Select enough showcase seeds and calibrate bot rating anchors in `ga.json.env.ladder`
to cover the expected player skill range. The arena orders bots by measured success and
then score. The final bot is the champion. Match ratings and trace scores serve different
purposes. The preset anchors define expected head-to-head score. The two episode checks
supply the actual scores on the shared scenario.

Pass the parsed file and package identity to `validateLadder(file, game)`. A game identity
has `id`, `version` and, when available, the headless rules `digest`. The digest also
scopes browser storage. Build and deploy the file with the exact game version that produced
it. The arena's v1 ladder is a solo showcase export. Multiplayer games can use it with a
solo showcase scenario in the same ruleset. Live multiplayer competition keeps its own
match authority. Showcase artifacts contain full snapshots and may be inspected by anyone
who can load the file. Keep training, held-out and other private evaluator records out of it.

## Select and settle a rival

```js
import { chooseMatch, createRatingStore, validateLadder } from './human-ladder.js';

const ladder = validateLadder(await (await fetch('ladder.json')).json(), game);
const ratings = createRatingStore(ladder.game, { storage: window.localStorage });
const match = chooseMatch(ladder, ratings.read());
if (match) {
  gameKernel.restore(match.trace.initial.state);
  // Once the rules verify the terminal human score:
  // const { profile, points, recorded } = ratings.record(match, verifiedScore);
}
```

If browser storage access throws, pass no storage to keep a profile for the current page.
The profile starts at 1000 with an uncertainty of 160 Elo points. Expected score follows
the 400-point Elo logistic curve. The update treats a verified score comparison as a win,
draw or loss and makes one Gaussian update to the logistic likelihood. The displayed
`±` value is the estimated standard deviation, with a floor of 60 Elo points. These are
local estimates tied to this ladder's rating anchors.

`chooseMatch` uses `ga window`'s inclusive 20–80% expected-score window and prefers
the opponent closest to 40%. It serves a fresh showcase scenario shared by that opponent
and the champion. On `null`, offer unranked play or add new public traces and calibrated
anchors in a later release. Once played, a scenario gives no further rating credit even
against a different opponent. A reload keeps both the rating and the played set. Treat
browser ratings as personal progress on that origin.

## Stage the replay in the world

Capture the human's starting snapshot and successful choices as
`{initial, decisions: [{before, move, tags}]}`. Capture `before` and the game's knowledge
tags before applying each move. An `id` string or `{id, params}` is a valid move. After the
run, pass the chosen match's `championTrace` to the kit.

```js
import { replayChampion } from './human-ladder.js';

const { beats, outcome } = replayChampion({
  trace: match.championTrace,
  human: humanRun,
  world: {
    restore: (state) => replayKernel.restore(state),
    snapshot: () => replayKernel.snapshot(),
    step: (moves) => replayKernel.step(moves), // Returns {tags} keyed by seat. Throw on rejection.
    verify: () => replayKernel.verifiedOutcomes(), // Arena verifier results keyed by seat.
  },
  decisionKey: (before) => before.turn,
});
```

Adapt the four world methods to your kernel. Use a separate kernel to preserve the finished
human run. The kit checks the initial state, reconstructs each champion decision in order,
checks its tags, state and hash, and compares the terminal result to the verifier.
Each returned beat contains the states before and after the move, the matching human
choice if available, the combined knowledge tags and a `highlight` flag.

Choose a stable key for a comparable decision opportunity. Turn works for a fixed action
cadence. Corner Market uses day plus order, price or trade phase, since one shopkeeper can
skip steps the other took. Use scalar keys unique within a run. The kit marks
different moves with at least one knowledge tag when both sides reached that decision.
Continue playing the champion's remaining moves after the player's choices run out.

Display the replay through the same game camera. Mark each divergent move where it was
made and leave enough time to see the world respond. In Corner Market a solid gold mark
follows the champion's action and a dashed mark shows the player's. Text comes from the
game's locale table and identifies the action or control. Keep rule IDs and evaluation
tags in the replay data. Allow a player to pause, step and return to their own final scene.

With explicit free-play seeds, a game may build a trace on demand by running its
frozen champion policy on the same initial state in the replay kernel. Supply only the
policy's ordinary observation and legal actions. For replay-only operation use the same
initial, frame and verified-outcomes fields as the arena; the rated ladder continues to
serve its published showcase traces.

In a source checkout, see the playable Corner Market fixture at `harness/cli/test/fixtures/env-market-ladder/RUN.md`.
[Game API](../../../kits/schemas/game-api.md)
