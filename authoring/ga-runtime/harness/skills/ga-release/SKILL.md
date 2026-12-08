---
name: ga-release
description: Prepare a local, bilingual store page and showcase kit from real browser play. Use for store copy, key art, titled covers (ga pack), a gameplay GIF, game capsules, screenshot captions, a gameplay trailer, hub media, or release handoff. Not for publishing to an external store.
---

# Store and showcase kit

Give someone a reason to play within five seconds. Lead with the action that makes the game worth opening. The store page puts an actual frame, the title, the pitch and the play link together. Show the world playing out its rules in the trailer and stills.

## Write copy from the player's point of view

Write one familiar title and one line per shipped locale. The portfolio requires `en` and `zh-CN`. The title should be easy to say and recall. The pitch uses an actual verb and a visible goal or stake. Keep claims within the current build. Keep domain terms when the game already makes their meaning clear.

| | English | 简体中文 |
| --- | --- | --- |
| Title | Cargo Rescue | 太空救援 |
| Pitch | Tow three stranded ships back to their landing pad. | 把三艘失去动力的飞船拖回停机坪。 |

Read each version aloud. Ask a newcomer what they expect to do after seeing the hero. Point each locale's play link to the real browser entry in that language and finish a run through it.

## Choose the frames

1. **Opening.** Capture the full world before input on the declared platforms and in each shipped language. Keep separate mid-play and result evidence. Use the actual shipped build at normal speed.
2. **Store screenshots.** Pick four to six distinct beats. Use the opening, the first physical action, a visible change during play and the result. Use extra slots for a distinct challenge or setting when the build has one. Pair the same moment in both locales. Write short captions that describe what happened or what a player can do. The page keeps captions in HTML so they stay legible at small sizes.
3. **Covers.** A store card is the first thing a stranger sees. Make it look like a released game: polished key art with the title on it, never a cropped screenshot and never art without a title. See "Make the covers and the GIF" below.

Keep the full screenshots for the gallery. The showcase still crops a real frame for its own capsule; for the hub card and store listings, use the covers from `npx ga pack`.

## Make the covers and the GIF

For a registry cover, declare the complete composition's provenance in
`store/cover.json.registrySource` and add `--registry-cover` to `npx ga pack <game-dir>`.
The preview and public registry both use the declared package cover.
[Cover handoff](../../../CONTRIBUTING.md#cover-and-local-preview)

`npx ga pack <game-dir>` works inside the game's `store/` folder.

**1. Key art.** Put two images with no text in them in `store/`: `keyart-16x9.png` (at least 1280 × 720) and `keyart-3x4.png` (at least 900 × 1200). Draw the 3:4 one for the tall shape; do not crop the wide one. Show the core action mid-moment, in the game's own look. Leave the top quarter calm, because the title goes there, and keep faces out of the bottom eighth. Only original characters and props.

If the person asks for drawn key art, run `npx ga pack <game-dir> --keyart`. It takes a screenshot of the game, writes `store/keyart-job/prompt.md` from the game's pitch, genre and look, and hands both to an image tool (`codex` by default, or the command in `GA_IMAGE_COMMAND`). Add `--no-run` to only write the job. Put a one-line `keyart.scene` in `store/cover.json` to say which moment to draw. Look at both images before going on; draw again if any text, letter or interface crept in. The tool never runs without `--keyart`.

**2. Covers.** Run `npx ga pack <game-dir>`. It sets the title in code on both ratios in the shipped locales.

| File | Size |
| --- | --- |
| `store/cover-16x9.<locale>.png` and `.webp` | 1920 × 1080 |
| `store/cover-3x4.<locale>.png` and `.webp` | 1200 × 1600 |
| `store/hub-cover.<locale>.webp` | 640 × 360, within the hub budget |
| `store/pack-sheet.jpg` | all four covers side by side for review |

The title comes from each locale table's `title`, or from `store/cover.json` `title.en` / `title.zh-CN`. Anything after a colon or dash is dropped. The logo may have at most four English words or eight Chinese characters; give a shorter `title` in `store/cover.json` if it is longer. The font is the style pack's display face (or `font.file` / `font.stylePack` in `store/cover.json`); Chinese falls back to the heaviest system Chinese face.

The tool measures the real logo on the page and refuses a cover when the logo leaves its safe box, is smaller than 8% of the cover height, or does not stand out from the art (3:1). The fill, rim and outline colours must also differ from each other by 3:1. `store/cover.json` can set `colors` (`fill` as one colour or `[top, bottom]`, `rim`, `stroke`), `logo.box` per ratio as `[x0, y0, x1, y1]` fractions (never in the bottom 20%), `logo.tilt` in degrees and `logo.scrim` from 0 to 0.7. Look at `store/pack-sheet.jpg` at card size before you keep it.

**3. Gameplay GIF.** Write a short script that plays the game with real clicks and keys: `export default async function (page, { seed, lang }) { ... }`, using the browser automation `page`. Then:

```sh
npx ga pack <game-dir> --gif <game-dir>/store/play-steps.mjs --from 2 --to 12 --size 960x600 --lang en
```

The game opens with `?seed=` and a seeded `Math.random`, so the same seed deals the same run. The window must be 2–20 seconds. `--from` and `--to` count from the start of the recording, or from the moment the script calls `mark()` (it is passed in with `seed` and `lang`). Mark the beat you want to show, so a slow machine that reaches it late still cuts the same moment. The tool writes `store/play.gif` and `store/play.webp`, each at most 3 MB, shrinking the width if needed, plus `store/play-sheet.jpg` with one frame per second for review. It refuses a window with a blank frame (99.5% one colour), with visible motion in fewer than half of its seconds, or with more than 4 seconds standing still. Pick the moment that shows the game's core action and its consequence. `--skip-covers` makes only the GIF. 3D games record far more smoothly with the installed desktop browser, which can use the graphics card: set `GA_CHROMIUM_CHANNEL=chrome`. Clicks on pulsing buttons can wait forever for the button to hold still, so prefer keys, or `page.mouse.click` at the button's position.

`store/pack-report.json` records the titles, sizes, measured logo box, contrast, key art hashes, font source, seed, window and motion for review.

You can re-record storefront media after `npx ga verify`. Replacing `store/play.gif`, its WebP or contact sheet, or the store covers keeps the verification digest. Ship files the game loads in `game/` so verification tracks runtime changes.

## Cut the trailer

Run `npx ga record <package> --serial --trusted-input --json` on the build you're releasing. The recorder emits `qa/video/recording.json` and clips. Play back the clips before choosing timestamps. Begin on a recognizable decision or motion. Show input, a world response and an ending within 15–30 seconds. Cut a shorter excerpt for hub browsing, at most 20 seconds. Each cut's `from` and `to` use seconds within the exported clip. Check the clip itself when the recording report lists source timestamps for an earlier cut.

The bundled cutter produces silent H.264 MP4 from the selected windows. It checks for `ffmpeg` with libx264 and can cut in the verification browser with canvas and MediaRecorder. Use `--browser-only` to exercise the browser path, or `--ffmpeg <path>` to check a specific binary. Leave a little room inside the duration limits for frame boundaries and review the exports at normal speed. Verify the opening, every cut and the landing. Check the cover and preview together against the 3,000,000-byte hub budget.

## Build the kit

Put `plan.json` at a common parent of the screenshot files and the recording folder. All input file paths are relative to the plan, except `clip` which is relative to its recording manifest. Play links resolve relative to the **output pages** or use a full HTTP(S) URL. They may use `?lang=en` and `?lang=zh-CN` against one browser entry.

| Plan field | Value |
| --- | --- |
| `id` | The same ID used for the hub card. |
| `palette` | The style pack's six-digit colors for `ink`, `surface`, `accent` and `onAccent`. Use a readable accent and foreground pair for the play link. |
| `copy` | `en` and `zh-CN` entries, each with `title`, `pitch` and `play`. |
| `shots` | Four to six objects, each with `files` and `captions` keyed by `en` and `zh-CN`. An input frame can serve both locales when it has no localized text. |
| `cover` | `shot` is the 1-based screenshot index. `locale` selects the shared hub cover. Optional `focus` is `[x, y]` in normalized source coordinates, default `[0.5, 0.5]`. Optional `zoom` runs from `1` to `2`, where `1` uses the largest 16:9 crop. Set `pixelArt: true` for nearest-neighbor resampling. |
| `videoLocale` | `en` or `zh-CN` to identify the language visible in the cuts. |
| `trailer`, `preview` | Ordered arrays of cuts, for example `{"recording":"qa/video/recording.json","clip":"win-desktop.webm","from":2.2,"to":8.0}`. A clip must be listed in that manifest. |

From the installed workspace, build into a new folder.

```sh
npx ga showcase /path/to/plan.json --out /path/to/new-showcase
```

The kit contains `index.html`, `zh-CN.html`, `media/` with the localized stills and capsules and the trailer, `hub/assets/<id>/cover.webp`, `hub/assets/<id>/preview.mp4` and the measured `showcase.json`. Use a loopback server or the team's preview host to check both pages at desktop and phone sizes. The generated media travels with the pages. The play links point to the separately served game. Keep raw QA screenshots, recordings and commercial references local. Copy the two approved hub files into `gamehub/assets/<id>/` when staging a hub update.

## Release checklist

Keep the release package within the allowed layout. Move development and review files
to a separate evidence directory, preserving their paths. Verify the game with
`--evidence-dir`. For catalogue publication the default directory is
`.ga-tmp/release-evidence/<id>/` beside the registry. Share the current-build acceptance
and reviews separately with the maintainer. [Package layout](../../kits/schemas/package-layout.json)
· [Submission workflow](../../../CONTRIBUTING.md)

If verification defers a local agent policy, have a maintainer inspect the files shown by
`ga trust <dir> --list`, approve them with `ga trust <dir>`, and rerun `ga verify <dir>` locally.
Share the resulting report for the reviewed build. Community CI does not use these approvals.

- [ ] The staged page opens in both languages. The play links launch the reviewed build and the game runs through a result and retry on the supported devices.
- [ ] The title, pitch and captions match the release. A newcomer can describe what they will do.
- [ ] The visual reviewer saw the four bilingual opening views, mid-play and result from this build, plus the selected capsule and the store layouts. Record the verdict or keep it pending.
- [ ] `npx ga pack` covers exist in the shipped languages and both shapes, and the GIF shows the core action. The trailer plays, the hub preview and cover fit the measured limits, and screenshots and video match that exact build. Check media rights and required credits before staging public files.
- [ ] The existing six release checks and owner decision have evidence for this build. Record outstanding issues and their owners. Confirm the support or feedback route and prepare a short build note when sharing an update.
- [ ] Open the staged delivery with the actual links and media once. Publish only when authorized, then verify it from the destination.
