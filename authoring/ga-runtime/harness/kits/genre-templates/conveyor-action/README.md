# Conveyor sorting (realtime threshold sort)

A realtime sorting template. Items ride a belt toward a three-way gate. Each item carries one measured value. Two inclusive lower boundaries split the range into three bins. The player flips the gate before the item crosses the striped cutoff; after the stripe the gate keeps its route for that item. The belt speeds up for the second half of the shift. The same rule kernel, action space, observation and reward serve every theme. A theme changes only its data, copy and art.

| Theme | Domain and rule | Look |
| --- | --- | --- |
| `default` — **Orchard Apple Sort** (sample) | Apples by diameter: under 60 mm, 60–71 mm, 72 mm and up (the agricultural standard machine sizing) | Flat Vector, golden-hour packing shed |
| `cider` — **Cider Apple Sort** | Cider apples by diameter on a faster belt | Cozy Pixel, lantern-lit cider mill |
| `mail` — **Night Mail** | Mail by weight band: Letter up to 100 g, Large Letter to 750 g, Small Parcel above (the cited postal carrier formats, weight only) | Monochrome Dither, travelling post-office carriage |
| `airport` — **Bag Drop Rush** | Checked bags: standard up to 23 kg, excess 24–32 kg, cargo from 33 kg (the cited airline Economy) | Bold Comic, airport baggage hall |

```sh
node harness/cli/ga.mjs init .ga-tmp/apple-sort --id apple-sort --title "Orchard Apple Sort" --template conveyor-action
node harness/cli/ga.mjs init .ga-tmp/night-mail --id night-mail --title "Night Mail" --template conveyor-action --theme mail
node harness/cli/ga.mjs init .ga-tmp/bag-drop --id bag-drop --title "Bag Drop Rush" --template conveyor-action --theme airport
node harness/cli/ga.mjs serve .ga-tmp/apple-sort
node harness/cli/ga.mjs arena .ga-tmp/apple-sort --split heldout --n 64 --policies informed,random
```

Tap a bin or press keys 1–3. The latest press is sampled at the next fixed tick. Escape toggles pause. Select the language in the top bar or append `?lang=en` or `?lang=zh-CN`. Append `?seed=17` for a seeded run. With `?fast=1`, the clock is manual and each click advances one deterministic tick.

## What the scene shows

A feed hopper drops stock onto the belt. A dial above the belt reads the current item's value, with the three bands painted in the bin colours and ticks at both boundaries; the exact number sits in the dial window. The gate lamp shows whether the route is set, switching or locked. Items slide down the active chute and pile up in their bin; a badge counts correct items per bin. Three workers react to every landing: they cheer a correct sort, wince at a wrong bin and scramble when an item falls off a closed gate. The belt speeds up and a beacon turns in the second half.

## Make a theme

1. Copy `rules/default.json` to `rules/<theme>.json`. Set two ascending `cuts` (inclusive lower bounds of bins 2 and 3), the seeded `sizes` (include both sides of each boundary), two `opening` values that fall in bins 1 and 2, the tick, settle and travel times and the three tier quotas.
2. Copy `theme.json` to `themes/<theme>/theme.json`. Give it a slug `id`, a `domain`, a 2D style `pack`, both locale tables, the first-look answer key and a `knowledge` block (goal, misconception, source URL, verification, boundary, camera) for the new domain.
3. Fill `art`: `render` (`vector`, `pixel`, `dither` or `comic`), `item` (`apple`, `letter` or `bag`), `bin` (`crate`, `hamper` or `cart`) and the colours (`fruit` is the item colour, `tags` the three band colours, plus belt, metal, chute and bin colours).
4. Put `wide.webp` (16:9 backdrop, floor from about 44% down, centre clear), `tall.webp` (9:16 backdrop, floor from about 36% down) and `cast.webp` (three workers × idle, cheer, wince, scramble on a 4×3 grid of equal bottom-anchored cells) in `art/<theme id>/` with a `provenance.json` holding each prompt. The materializer copies them to `game/assets/art/` and records them in the asset manifest.

The verifier scores correct sorts and checks the tier quota. [Visual and rule references](references.md).
