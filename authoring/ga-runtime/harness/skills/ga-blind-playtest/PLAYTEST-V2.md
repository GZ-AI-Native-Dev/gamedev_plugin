# First play

Start in a fresh browser session with no prior game state. Open the preview at normal
speed with the game's guidance enabled. Use the visible controls with mouse, touch or keyboard. Keep
source, scripts, strategy notes and earlier runs closed. Ask the builder for launch help
only. If you already saw the opening, received a hint or watched someone play, say what
you saw and when. Keep any resulting observations as follow-up evidence.

1. **Around five seconds.** In your own words, say what you're doing here, what you're
   trying to achieve and which visible object or control you'd try first. Say if you're unsure.
   If you've already acted, say what led to that action.
2. **By 60 seconds.** Record the first thing you actually tried, what you expected and
   what changed on screen. Say what you think your next goal is and whether you've reached
   the first goal. Keep the last thing you saw or tried if you stopped sooner. Note pauses
   and interruptions. If no one timed a moment, leave the time unknown.
3. **Result and retry.** If you reach a normal result, say what happened and why you think
   it happened. A loss is an ending too. Say whether you want another go. If you retry, note
   which control you used, what reset and what you changed. A second viewport after this run
   is follow-up evidence. If you leave early, record the reason you know, the last visible
   state and which steps you missed. An interrupted tool or connection can end the session.

If you can capture real game screenshots, save them under `shots/` in the pack. Use
distinct images for the opening and result. An extra first-action or last-visible frame
can help reproduce an issue. Leave missing images pending.

Write `playtest.json` in the pack, or to the report path specified by your session prompt.

| Field | What to record |
| --- | --- |
| `player`, `packId` | Your actual identity or agreed participant label and the ID from `.ga-blind.json`. |
| `source` | `human` for a person or `agent` for an independent agent using the visible game. Fixed input sequences go in the scripted QA record. |
| `reachedEnding` | `true` if you saw a normal ending in the agreed run, `false` if you stopped first. |
| `firstPlay` | `goal`, `firstAction`, `result` in your words. When available, add `startShot` and `resultShot` with separate `shots/` paths. Omit unobserved values. |
| `issues` | An array. For each observed game issue include `severity`, `repro`, `consequence` and an `evidence` path if you have one. Use `[]` if you have no issue to report. |
| `blocker`, `pending` | If play or review could not be completed, describe the blocker if known. List missed steps, devices, locales or captures in `pending`. |

Use `P0` for blocked play, `P1` for serious confusion or a broken core action, `P2` for
recoverable friction and `P3` for minor issues. Add your first-minute notes, earlier
exposure and retry in `observations` if available. Leave a failed click, unclear goal or
missing result in the record as it happened. The organizer imports the returned pack with
`ga blind-import <pack> <dir>` or finishes the prepared session.
