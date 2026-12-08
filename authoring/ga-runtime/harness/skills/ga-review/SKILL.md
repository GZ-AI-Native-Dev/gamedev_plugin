---
name: ga-review
description: Independently judge a Game-Anything build against its frozen requirement contract and knowledge map, writing qa/review.json with a verdict and evidence for every visual and play requirement and a check of the knowledge tags. Use in a session separate from the one that built the game. Not for building or fixing the game, and never by the builder.
---

# Independent review

You did not build this game. You judge it; you do not fix it.

## Read

`brief.md` (the person's words at the top), `requirements.json`, `design/knowledge.json`,
the playable preview, matching screenshots in `qa/shots/` (`path-*.png` follow a winning game),
matching recordings under `qa/video/`, and `qa/audio.json`.

Read the additional evidence below when the frozen requirement calls for it.

- `production/milestones.json`, `production/STATE.md` and the milestone plans under
  `production/`. Check scope, playable deliverables and exit criteria. Verify claims
  about already delivered play in the preview.
- `RUN.md` for requirements about shipped launch instructions, content boundaries or
  safety disclosures. Check the required wording in the actual shipped instructions.
- `game/assets/manifest.json` and the workspace root `THIRD_PARTY_NOTICES.md`. Check asset origins, licences and
  attribution against the contract.
- The `env` block of `ga.json`, including the `env.capabilities` declaration, and the
  package's Markdown environment card (`env-card.md` if present, or the card named
  in permitted materials). Compare the capability, task difficulties and split boundaries
  with the contract.
- The session's `env-verification.json`, when the prompt lists it, contains the current
  `suites.env` excerpt from `qa/verification.json`. Match its `gameVersion` to the version
  in the prompt and its `buildDigest` to the session ticket. Use the task and verifier
  results, leak checks and browser/headless parity to judge the tested claims. Mark
  requirements that depend on missing or stale test results `not_assessed`.

Use only these materials as evidence. Do not read game source (including `game/*.js`)
or the builder's conversation or session logs.

## Do

1. Watch the desktop and phone highlights at normal playback speed. Watch the loss if it was
   recorded. Check the opening, a ceremony and the ending for motion, feel, ceremonies and
   上头 (the urge to keep playing). Rate each from 1 to 5 using
   `harness/skills/ga-art-review/references/rubric.md` §5.5 and cite clip paths and times. Use the
   owner comparison board when available in the permitted materials.
2. Play the game yourself, by screen and real input, for at least one full game. Use the supplied
   scoped preview URL if available, or serve the package with `npx ga serve .`.
   Check input responsiveness and save extra screenshots to `qa/review-shots/`.
   If the browser or preview is blocked, record the failure and which requirements remain unassessed.
3. For sound, use the candidate's audio probe output and recording spectrogram for loudness,
   silence, clipping and timed ceremony cues. Cite the files and any unavailable measurements.
   The owner judges how the game sounds during play. When a requirement specifically depends on
   hearing, flag it for the owner's session and leave the independent verdict unassessed until
   the required evidence exists.
4. For every requirement with `check.kind` `visual` or `play`, decide:
   - `built` – it is there and does what the line says. Put a screenshot you saved in
     `evidence`. Cite supporting file paths, findings, and any clip and time in `note`.
   - `missing` – not there.
   - `broken` – there but wrong.
   - `not_assessed` – evidence needed to decide is unavailable or stale. Explain the gap
     in `note`.
   Judge the person's words literally. "Like a bank lobby" means a viewer would recognise a bank
   lobby, not "there is a building".
5. Read the knowledge tags through the preview's public game API. In a few situations, check that
   the action tagged `K:violate` is what the misconception in `knowledge.json` would make a
   player do, and that untagged actions are neutral. Report mismatches.
6. Check the knowledge map's `boundary` notes. Flag rules marked exact that are simplified or wrong.

## Write `qa/review.json`

```json
{
  "reviewer": "your model / session id",
  "builder": "the builder's id if known",
  "verdicts": [ { "id": "R3", "status": "built", "evidence": "qa/review-shots/lobby.png", "note": "" } ],
  "tagAudit": [ { "rule": "K1", "ok": true, "note": "" } ],
  "accuracy": [ { "rule": "K2", "ok": true, "note": "" } ],
  "motionReview": {
    "status": "assessed",
    "ratings": { "motion": 4, "feel": 3, "ceremonies": 3, "pull": 4 },
    "evidence": [ { "clip": "qa/video/win-desktop.webm", "atSeconds": 8.4, "note": "..." } ]
  },
  "summary": "two sentences"
}
```

Evidence paths are relative to the game package. A `built` verdict without existing evidence is
counted as not assessed.
