# Blind play evidence and common mistakes

Keep the participant's words, actions and visible responses together. A report can be
worth keeping when play stops before a result. The examples identify which observations
are archived, which came from a tool and which are only examples of how to record a run.

## First goal at 60 seconds

This fill-in example uses an imagined delivery shift to show how an unfinished sample
reads. The times and quotation are illustrative.

| Moment | Observation |
| --- | --- |
| Opening, about 5 s | “I think I have to send this crate out before the bell. I'd try the blue lever.” |
| First attempt, 12 s | Pulled the lever, expecting the gate to open. The gate stayed shut and a light came on above the loading tray. |
| At 60 s | First goal `not_reached`. The crate was still on the bench. “Maybe the crate has to go in the tray first.” |
| Completion | First-minute sample `complete`. Run still in progress at sampling. Ending and retry pending. |

Record the planned attempt even if the player touches something else. If they leave at
23 s, keep the observations up to 23 s, mark the 60-second sample `not_observed` and
record the actual exit reason if known. When no timing was collected, leave it unknown.
The 60-second entry belongs in the optional notes, for example `observations.firstMinute`.

## Technical early exit before any visible play

In an archived preflight for `ex-physics-3d` (version `0.3.1`, playable digest
`sha256:5f0385da3d0b1176ab0dd21c8083c1d62a0c6832ff14a418bafc6f2bd653816d`),
the browser tool logged that fonts had loaded, then timed out after 10,000 ms while
capturing its preflight frame. The agent did not start gameplay. Record the trigger
and tool error. Leave the opening, first action, ending and retry pending. A timeout
alone gives no evidence that the player saw a blank game or that the game crashed.

The following is a reusable early-exit shape based on that record. Replace the
participant, pack ID and blocker with the actual values from the run before import.

```json
{
  "player": "REPLACE_WITH_PLAYER_LABEL",
  "packId": "REPLACE_WITH_ID_FROM_PACK",
  "source": "agent",
  "reachedEnding": false,
  "issues": [],
  "firstPlay": {},
  "blocker": "Preflight timed out during frame capture before gameplay.",
  "pending": ["opening", "first action", "60-second sample", "ending", "retry"]
}
```

Completion `incomplete`. If the player actually saw a broken control, use a separate
issue with its severity. Repro should specify the mode and viewport, the last state that
worked, the attempted input, what happened and what the player could no longer do. An
observed normal loss gets `reachedEnding: true`, even when the player stops after losing.

## Prior exposure and pauses

Record earlier play on another device and any opening images the reviewer saw before interpreting their first actions.

If someone says “the blue lever is the right one” at 10 s, preserve any valid responses
before 10 s and mark the rest as assisted. If an input arrives late because the reviewer
paused to inspect a frame, record the pause and what arrived late. Replay the visible
sequence separately to investigate timing. A click log alone leaves the reason uncertain.

## Evidence to send back for correction

| Bad example | Repair |
| --- | --- |
| “Player understood the goal because the script won.” | Keep the tool result and its `source`. Mark the human goal and explanation pending. |
| “The player finished,” with the last captured state at a checkpoint. | Record the checkpoint and agreed scope. Mark `reachedEnding: false` if the agreed run ended unseen. |
| Opening and result both point at the opening image. | Keep the real opening. Leave the result image pending and preserve the reason it is missing. |
| “Nobody knew what to do,” based on a single fast repeat tap. | Record the input and actual visible response. Ask the player what they expected. Keep the cause open if nobody reported it. |
| A report is returned after a playable file changed, so its ID or digest is edited to fit. | Archive the original pack under its actual build. Export the new build and collect fresh evidence. |
