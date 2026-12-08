# Production data contract

The selected [workflow JSON](workflows/) supplies the paths, row minimums, required fields and
reference checks in addition to [_base.json](workflows/_base.json). Paths are relative to the game
package. The workflow's own minimums are slice floors. The PRD and milestones own release counts.
Keep stable data IDs across both locales. Refer to locale keys for displayed names, goals and
descriptions. Use the same data loader and rules for playable and headless scenarios.

Use UTF-8. Markdown uses ATX headings such as `## The screen` with prose or table entries
underneath. Discipline templates can keep numbering such as `## 1. Screens and states`.
A heading needs the configured number of words below it. Headings, comments, fenced
blocks and image links do not contribute to its word count. Both Latin and CJK prose are
segmented into words. Delete prompts and placeholders before review.

## Shared tables

| File | Row meaning |
| --- | --- |
| `design/levels.json` | Follow the repository's [levels schema](../../kits/schemas/levels.schema.json). Use stable ASCII beat IDs matching the controller's `phase()`. A separate `design/levels/<beat>.md` explains every beat, including the opening and endings represented as beats. |
| `design/balance.json` | One tunable per row. Record `id`, `unit`, bounded numeric `min`, `start`, `max`, and the `target` evidence. Keep IDs stable when results change. |
| `design/style-frames.json` | One treatment per row. Record `id`, local `file`, `status` (`selected` for exactly one, `alternative` for the others), `stylisation`, `palette`, `camera` and `conceit`. Attach actual images, with separate paths for each treatment. |
| `design/assets.json` | Per asset record `id`, `purpose`, `size` at play scale (with units), `placement`, `states`, `animations`, `source`, `recipe`, `costMinutes`, `costMinorUnits` and `currency`. Put the provenance or reproducible authoring location in `recipe`, including upstream license for reuse. Actual shipped file provenance goes in `game/assets/manifest.json`. |
| `design/audio-events.json` | One cue per row. Supply `id`, observable `trigger`, `bus`, playable `source` or synthesis recipe, `priority`, `lengthMs` and `visualEquivalent`. |
| `production/milestones.json` | Ordered rows with `id`, `kind`, `scope`, `deliverables` and `gates`. Kinds run graybox, vertical-slice, one or more content increments, content-complete, polish. Gate names are specified by milestone kind in `_base.json`. Every ID has a same-named Markdown milestone. |

The levels file is a versioned object with a `beats` array. The other shared files are top-level
arrays. Here is a balance row.

```json
{
  "id": "silt-per-turn",
  "unit": "tonnes per turn",
  "min": 0,
  "start": 4,
  "max": 12,
  "target": "The main gate remains passable on seed 71 after two scheduled dredges."
}
```

## Genre tables and evidence

A workflow's Markdown describes when its tables are authored, when they acquire measured
data, and what to run. Keys are declared in the matching JSON. Unless a rule declares
an `array` key, the table is a top-level array. Common types are trimmed nonempty `text`,
stable ASCII `id`, `texts` or `ids` lists, finite numbers and bounded integers. Array
descriptors list allowed literal values. `coverBeats` matches the exact set of playable IDs,
while `references` links a field to the target table and column. `file` requires a nonempty
package-local file. Use empty arrays where the schema allows one and there really are no
values, such as the prerequisite list of a starting technology.

For runtime tables, make the loader read these files and use stable keys in saves, replay inputs
and map references. Run a known seed first, add a new row through the loader and replay the
old seed before reporting the content increment.

The headless loader reads `game/ga-kernel.js` and a self-contained `game/rules.js`. For tables used
by the rules, keep the authored JSON in `game/data/` and use a package-local script to validate it
and embed it in `game/rules.js` at build time. The browser and headless loader use that same file.
Give the script a read-only `--check` that regenerates the expected bytes in memory and fails if
the shipped bundle differs. Run it before `ga validate <pkg> --only env`. Save the command, bundle
identity, one replay that reaches the new content and the unchanged result on the older seed.

Keep results such as solver counts, timing,
economy runs and full-play witnesses traceable to a build, command and input seed. The
production suite checks declared structures and relationships on disk. Run simulations,
solvers and playtests for empirical evidence and save their output with the milestone.
