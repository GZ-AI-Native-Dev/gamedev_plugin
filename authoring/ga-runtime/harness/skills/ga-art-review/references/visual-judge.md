# Visual comparison

Use this still-image comparison alongside the [independent art review](../SKILL.md). Give the reviewer the opening,
a live decision and a result at 1280 × 800 and 390 × 844 in English and Simplified
Chinese. Capture a real playthrough at those sizes and keep the files local.
Record the seed, route, viewport, locale and current playable build digest
alongside the images.

## Build a comparison plan

Use a version 1 JSON plan. Resolve image paths relative to the plan and freeze
each original file with `shasum -a 256`. Place the images under the plan directory. To use
a different approved evidence directory, pass its path as `evidenceRoot` to both judge calls. Keep the plan and reference files steady
while iterating on the game. A changed build needs new candidate screenshots and
a new run.

| Field | What to record |
|---|---|
| `mode` | `game` |
| `buildDigest` | The playable digest returned by `playableIdentity` |
| `pack` | The game's `style.pack` ID and the current digest returned by `stylePackDigest` |
| `builder`, `builderModel` | Builder session name and actual model ID |
| `brief` | The activity, its main verb and the agreed art direction |
| `checklist` | Observations specific to the activity, keyed by `premise`, `artSystem`, `ui`, `subjects`, `defaults` or `placeholders` |
| `anchors` | Rows with `id`, `file`, `sha256` and `kind` |
| `screens` | Twelve rows, one for each moment, size and language |

For a `sample` anchor, capture the playable gallery scene for the chosen pack and
set the anchor's `pack` to its ID. Include the pack's cited screenshot URLs as
`reference` anchors, with `source` exactly as cited by the pack and a `note`
describing the useful visual treatment. Record author and licence where provided.
Pick comparisons that share a visual problem, such as a focal object disappearing
behind controls on a phone. An opening on one game can be compared with a different
moment on another if the shared visual problem is visible in both. Use
`localOnly: true` on any private candidate or reference.

A screen row uses this shape. Repeat for stages `first`, `mid-play` and `result`,
views `desktop` and `phone`, and locales `en` and `zh-CN`.

```json
{
  "id": "first-desktop-en",
  "file": "shots/first-desktop-en.png",
  "sha256": "<64 lowercase hex characters>",
  "stage": "first",
  "view": "desktop",
  "locale": "en",
  "anchors": [
    { "id": "pack-opening", "compare": "How the first target stands out from the scene." },
    { "id": "released-game-shot", "compare": "How the controls leave room for the first action." }
  ]
}
```

The checklist supplements the shared bar. A fishing opening might ask whether
the rod and landing spot read at phone size. A result might ask whether the catch
is easy to find while the player can still see the water. Keep directions tied
to visible features.

## Run and read a review

Run `ga judge <dir>` for a game with a plan in `qa/visual-judge.json`.

The human board is the default. After confirming the brief and screenshots may be shared
with the provider, pass `--judge-host codex`, `--judge-host claude`, or a quoted
`--judge-host "command:<argv>"` for another model host. [Review hosts](../../../../integrations/HOSTS.md#model-hosts)
Name the vision model with `--judge-model <id>`. The module makes a fresh call for each order,
sends the two still images directly, and checks the effective model in the
response. Using the
same model as the builder requires `--allow-same-judge-model`. A different session
on its own does not qualify. A provider failure leaves unfinished pairs pending
and writes the human board. Use the human host for private references.

For a human review, open the generated `index.html` from disk. Use the brief,
choose a winner or tie, record a reason for each side and mark a crop on each
image. After both orders of every pair, download the ballots and rerun the command
with `--judge-ballots <file>`. Use a reviewer who did not build the game.

`result.json` gives the raw swapped votes, the decision after the checklist,
written reasons, and paths to PNG crops with digests. Agreement between the two
orders yields their shared win, tie or loss. A preference that changes with
order becomes a tie. A core checklist failure in either candidate view caps
the pair at loss, including a focal placeholder or emoji stand-in. Unseen
evidence leaves an otherwise passing pair pending. Each screen must meet the
pack sample and a cited reference. The static review measures visible finish
and legibility. Keep motion, input and play quality in the live review.
