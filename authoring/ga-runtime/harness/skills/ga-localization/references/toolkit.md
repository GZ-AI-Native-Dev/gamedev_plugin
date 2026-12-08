# Localization toolkit

## The words players need to act

Capture the opening and final decision in each locale. If a circuit action says “open”, include
the switch, wiring and affected lamp in the translator's context. An instruction and the result
can use different words even when they refer to the same switch. Keep the underlying action ID
and rule stable. Play the same trace and compare the localized decision cues at the actual size.

## A glossary the game can check

Set `"glossary": "design/glossary.json"` inside `ga.json.i18n`. Store the glossary
with the game. For each concept include the context and the string keys where
its form must appear. Use JSON Pointers, such as `/dialogue/0/line` for an array
item. Escape a literal slash as `~1` and a tilde as `~0`.

```json
{
  "terms": {
    "float": {
      "meaning": "The piece on the line that dips when a fish bites.",
      "keys": ["/gear/float", "/prompt/watchFloat"],
      "locales": {
        "zh-CN": { "preferred": "浮漂", "avoid": ["鱼漂"] },
        "en": { "preferred": "float", "variants": ["floats"], "avoid": ["bobber"] }
      }
    }
  },
  "shared": {
    "/gear/reelModel": {
      "locales": ["zh-CN", "en"],
      "reason": "Identical model designation printed on the reel."
    }
  }
}
```

Use each preferred term or one listed variant at each listed key. Put a form in
`avoid` if its appearance at those keys would make the concept inconsistent.
The check looks for whole Latin terms and literal phrases in scripts such as
Chinese, and ignores case, full-width variants and repeat spaces. Keep key lists
focused on direct references where a word must appear. `shared` applies at one
key across its listed locales. Use it for things like a named brand or model.
If the strings diverge, update the entry.

Read these fields under `suites.i18n.details.diagnostics`.

- `untranslated` marks same-key copy identical across different languages,
  Latin-only multiword lines in Chinese, and any extra locale that exactly
  replays a base locale's sampled visible text. Review names and borrowed words
  in context. Numeric text and standalone named variables need no copy report.
- `glossary` gives the locale, string pointer and concept for each terminology
  finding. The `copy.terms` list has its own purpose. It tracks the few unfamiliar
  terms used in the opening and checks when the world introduces them.
- `reading` gives the longest sentence and lines to reread per locale. English
  has an estimated grade and Simplified Chinese has a density hint based on
  segmented words with four or more Han characters. A short phrase has too
  little text to grade. Other locales get a word count. A dense line merits a
  read in context with the actual speaker and timing.

For a table-only pass, use `localizationDiagnostics(loadPackage(gameDir))`
from `harness/cli/lib/i18n.mjs` and `harness/cli/lib/runtime.mjs` in Node. Use the browser
replays for layout and fallback evidence.

## Stress the layout with a pseudo-locale

Use a QA copy of the package. Generate the table from English, using the path
in `i18n.dir` if the game sets one. Run this command from the source checkout
with `qa_game` set to the copy's directory.

```sh
node harness/skills/ga-localization/scripts/pseudo.mjs "$qa_game/game/i18n/en.json" > "$qa_game/game/i18n/en-XA.json"
```

In an installed workspace the script is also under
`node_modules/game-anything/harness/skills/ga-localization/scripts/`.
The generator accents text, adds width inside words and wraps each text string
in visible brackets. It preserves object keys, arrays, numeric leaves, markup
tags and entities, and named tokens such as `{fish}` and `{{fish.count}}`.
If the game uses another message syntax, protect that syntax in its generator
and verify each rendered variable. Keep formatting and interpolated values
as functional as they are in English.

In the QA build, let `?lang=en-XA` load the generated table through the same UI
path as English and set `<html lang="en-XA">`. Keep `en-XA` out of
`i18n.locales` and the shipped picker. Temporarily set `"pseudo": true` in
`ga.json.i18n` and run `node harness/cli/ga.mjs verify <qa-copy> --only i18n --json`.
Look in `suites.i18n.details.diagnostics.pseudo` for status, per-viewport
samples and screenshot paths. Compare the same seed and decision at desktop,
the smallest shipped phone and landscape when supported. Check the opening,
the longest label or caption mid-play, both results and retry. An unexpanded
label is a lead to inspect for hard-coded copy. Check canvas text, embedded art,
screen-reader labels, live announcements and scrollable panels directly.
Ship the release tables and runtime without the QA-only switch or table.

## Add a third release locale

1. Agree on an audience and a language tag such as `fr`, and add it to
   `i18n.locales`. Keep Simplified Chinese and English. Add a matching JSON table
   under `i18n.dir` and the new locale's glossary forms. Write from the same
   intent and decision. Keep stable string and action IDs, then check
   interpolation, plural forms, names, fonts and script coverage.
2. Let the runtime's exact supported-tag lookup load the table. A template that
   chooses between English and Chinese with a ternary needs a supported-tag
   list with the manifest's default as fallback. Set the document's `lang`
   and appropriate `dir`. Use the real locale for number, unit and date format.
   Localize the picker, the page title, accessibility text, notifications,
   subtitles and results. If the picker switches in play, save and restore or
   redraw the current run. Keep both base choices directly selectable.
3. For right-to-left scripts, check inline direction, focus order, controls,
   numbers in mixed text, and canvas text alignment. Arrange directional icons
   by what they mean in play. Try the new locale at all shipped viewports.
4. Run the i18n verifier. Confirm the extra locale has browser samples with its
   own document language and the same state and endings as the base locales.
   Exercise all required live switches, longest strings and the correct
   glyphs in the browser. Extend the [native-reader review](native-reader-review.md)
   with a reviewer who can read the added locale in context.
