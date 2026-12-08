# Play-first acceptance

## Agree on what to compare

At concept time, select a playable game from the [genre teardowns](../../ga-game-design/teardowns/).
In published `brief.md` and `design/concept.md`, record the genre, mechanism, teardown path, and
the decision and payoff the reviewer will compare. Keep the playable source and version in private working notes. Keep that segment fixed
across updates. A fishing game might compare reading a bite and recovering from a late strike.
Use the new game's own rules, species, water, scene and controls.

## Record a session on the release candidate

1. Bind the required `ga verify` output to the candidate digest. A launch failure or dead control
   goes back to the builder with a reproduction. Apply the full verification plan and its budgets.
2. Play the agreed reference segment first. Record the move you tried and what it changed. If
   access fails, use footage for a provisional critique and leave the scored comparison pending.
3. Open the candidate normally and start the timer at entry. At five seconds, record what you
   think your job is. At the end of the first minute, note the first purposeful action, whether a meaningful
   choice has arisen and how the world answered it. Continue to a result and retry. Record the
   point of any stall or exit, including the action and the visible state.
4. Before looking at the automation output, let the player estimate reference attainment (RA)
   as a percentage for the agreed decision and payoff. Ask what the player did in each game,
   what the world showed, and which difference drove the estimate. Record the percentage and
   exact comments before assigning grades.
5. Save the reviewer, date, candidate digest, URL, reference segment, elapsed times, device,
   locale and evidence paths with the milestone. Record one observed incident for each grade.

## Four grades and the release floor

Read across the five levels for each of the four dimensions. Use pending if the session lacks
an observation. Human scores come from direct play of both games.

| Observation | D | C | B | A | S |
| --- | --- | --- | --- | --- | --- |
| Stability | Run cannot reach a result or retry | Repeated stalls or faults interrupt ordinary play | A player finishes and retries despite visible faults | One-off glitches leave the run intact | Opening, play, ending and retry remain steady throughout |
| Playability | No workable action toward the goal | Some controls work but the main activity falls apart | Player completes a loop and can describe a decision worth making, with friction | Choices and recovery flow with small control or pacing issues | The agreed activity feels as natural and rewarding to play as the comparison |
| Visuals | The world or essential targets are missing | Players struggle to read a bare or inconsistent scene | World, controls and result are legible in the intended style | The scene and interface look complete apart from small gaps | Opening, active scene and ending sustain the comparison's level of visual finish |
| Interaction feedback | The response is absent or points to the wrong outcome | The player often needs to guess what a move did | Core outcomes can be read, with some weak or uneven cues | Key responses are immediate and easy to distinguish | Object, motion and sound cues clarify cause and consequence throughout play |

The lowest grade caps acceptance. S/A/B/A yields B. A C or D blocks release, and a pending
grade leaves acceptance pending. Keep the reported RA even when it differs from the cap.
Resolve hard blockers first. Among comparable experience issues, address playability, then
visuals, interaction feedback and stability. Release requires all four grades at B or above,
current-build verification, a passing visual review and owner acceptance on that build.

## Save the publication decision

Save the direct-play record with the milestone. For public publication, summarize its decision in
`qa/acceptance.json` within the detached evidence directory.
Copy `buildDigest` from `ga build-id <dir>` for the build the reviewers
and owner accepted.

```json
{
  "version": 1,
  "buildDigest": "sha256:<current playable digest>",
  "grades": {
    "stability": "S",
    "playability": "A",
    "visuals": "B",
    "interactionFeedback": "A"
  },
  "visualReview": { "reviewer": "<visual reviewer's name>", "verdict": "pass" },
  "ownerAcceptance": { "owner": "<owner's name>", "verdict": "pass" }
}
```

Use `pending` for any grade or verdict still awaiting review. Record a passing visual verdict
after the visual reviewer checks the current build's captures. Record a passing owner verdict after
the owner plays and accepts that build. Save the decision before the final verification run
because the verification report's package digest includes this file. Both public registry
levels require the decision. Local previews can be listed while acceptance is pending.

## Turn a player comment into a retest

Across two or three playable updates, keep the player comments, RA and grades for each build.
A comment such as “I reeled in because the float looked like it had sunk” identifies a moment
worth reproducing. Trace it to the action and requirement, revise the cue, then ask the player
to revisit the same decision in the new build. Record the reference segment, exact comment,
requirement IDs, change and result together. Use focused machine checks to reproduce failures
and guard the repair. A failed gate needs a defect report and fix. Pick experience revisions
from observed play and player comments.

## Provisional review when human play is pending

For a provisional critique, inspect the chosen reference and follow the normal candidate route
from opening to decision to result and retry. Include absolute paths for both locales at
1280×800 and 390×844 on the opening, plus a mid-play frame, a result frame and the linked
reference evidence. Say which moments were observed. Use this record:

```text
Provisional play review
Build, reference segment, locale, device, replay times and frame paths
Stability — observed issue or pending evidence
Playability — compared decision and its effect
Visuals — compared frame and what the player can read
Interaction feedback — action, response and evidence locator
Priority change and replay for the retest
Human RA, four grades and owner acceptance pending
```

Owner acceptance remains pending until the owner plays and responds.
