# CJK, Latin and bidirectional game text

Use this recipe when adding a script or revising the HUD, captions or dialogue
around long player-facing values. Start on a game copy and keep the original
languages available. Use the [locale toolkit](toolkit.md) for table shape,
terminology and pseudo-locales.

## Keep the decision the same in every locale

1. Declare the shipped tags and default in `ga.json.i18n`. Keep `en` and
   `zh-CN` and add the new table with the same keys, placeholder names and leaf
   types. Use the exact supported tag from `?lang=` or the manifest default.
2. Render a whole message from a translated template. Give each placeholder a
   meaning and bounds, such as a model code, up to 99 deliveries or the longest
   accepted berth name. Let the translator order the slots. Format numbers and
   units from the same raw values with the active locale where appropriate.
3. Keep the original in-game picker available. Mark the live control with
   `data-ga-locale-switch`. Change `html.lang`, set `html.dir` from the loaded
   locale's direction and redraw the current run. Refresh text, captions and
   accessible names. Keep the active control and focus usable without moving
   the game to a different rule state.
4. For each language in scope, replay a fixed seed and the same action IDs
   through the result and retry. Compare observable state, phase, status and
   legal IDs after each move. When a mid-run switch is supported, compare these
   values immediately before and after the switch and continue that trace.

## Let text shape and wrap

| Text | Layout recipe | Check in play |
| --- | --- | --- |
| CJK | Let the text engine break at the language's normal opportunities. Use the relevant `lang` on mixed-script passages and allow the box to grow. | Check a long line without spaces, opening brackets at line ends, closing punctuation at line starts, embedded Latin tokens and the line's final cue. |
| Latin | Wrap at words first. Allow a truly long unbroken value to wrap using `overflow-wrap: anywhere` where it can safely be read across lines. Allow flex and grid children to shrink and rows to grow. | Check long compounds, accents and a line with the widest plausible substitutions, at the actual font and UI size. |
| Arabic or other RTL text with Latin runs | Set base direction on the container and use logical layout properties, such as `padding-inline` and `text-align: start`. Isolate interpolated values in DOM text with `<bdi dir="auto">` for names or `<bdi dir="ltr">` for a known LTR code. Insert values as text nodes. | Read joining and marks, brackets, decimal separators, signs, units, codes and sentence punctuation around slots. Tab through the resulting layout and check physical map directions. |

Leave a real arrow or compass direction tied to the map. A reading-order
affordance, such as going to the next dialogue page, can change direction
with the interface. Keep sequence and focus order in the markup as layout
reflows. Test both when a narrow column stacks the controls.

For text drawn into canvas, use the active locale's base direction on the
drawing context and shape each line as a whole using a renderer with script
support. Keep logical text order. Use a text layout path that understands
line breaks, bidi isolates and the font's shaping. Where only plain text
is available, wrap a known LTR value in LRI/PDI and an unknown-direction
value in FSI/PDI, keeping the pair inside one logical text span. Drawing
each character separately can break letter joining, marks and visual order.
Check glyph fallback and line metrics after the actual fonts are ready.
Put essential text and controls in DOM when the renderer cannot supply a
legible, operable equivalent. [Canvas equivalents](../../ga-accessibility/references/canvas-equivalents.md)

## Handle the longest values

Exercise the longest permitted localized name, largest number, narrowest
viewport and largest supported text size together. Reserve lines for action
labels, hazards, amounts and the reason for the result. Reflow, expand the
panel or shorten the surrounding phrase while retaining the decision cues.

Use a compact representation for secondary information when the player can
open the full value. A cargo log can show the last two digits as an explicit
suffix and expose the full identifier in a native disclosure. For an arbitrary
label with a constrained width, measure against the loaded font and cut on
grapheme boundaries, for example using `Intl.Segmenter(locale, { granularity:
'grapheme' })`. Measure the candidate with its ellipsis and applicable text
direction. Keep abbreviations outside translated action IDs and never cut in
the middle of an isolate. Make the full value available to pointer, keyboard
and touch users and check that assistive technology reads it in context.

## Play the harbor copy

Two language choices switch in-page. Arabic adds a
right-to-left HUD while the fixed map retains its route. Sail moves the boat
to the next stop and Wait counts a move without advancing it. Four sails
deliver the parcel. The cargo record shows the suffix `…-07`; its disclosure
shows the full code and long destination in each script.

To apply the same layout in a different checkout, put the following mixed
record into an existing playable copy and keep its rules module unchanged.
Place the code in a `bdi` with `dir="ltr"` and the destination in a `bdi`
with `dir="auto"`. Insert the literals and slots in the order in the table.

| Locale | Record template | Destination sample |
| --- | --- | --- |
| `zh-CN` | `货号 {code}，送往「{dockName}」。` | 旧钟楼下的夜班交货泊位（西段） |
| `en` | `Parcel {code} is bound for {dockName}.` | The Night Dispatch Berth beneath the Old Western Clock Tower |
| `ar` | `الطرد ({code}) متجه إلى {dockName}.` | مَرْسى التسليم الليلي تحت برج الساعة القديم في الجهة الغربية |

Try `RX-0123456789-SPRING-ESTUARY-NIGHT-DISPATCH-07` in the code slot. Set the package path and serve it locally.

```sh
copy=./path/to/harbor-package
node harness/cli/ga.mjs serve "$copy"
```

At the printed address, open `?seed=1001&lang=en`, `?seed=1001&lang=zh-CN`
and `?seed=1001&lang=ar`. Open the cargo record, Sail once and change
language. The run stays at port 1, move 1, phase `outbound`, with
`sail` and `wait` available. Continue with Wait, Sail, Sail, Sail.
The result is `won` at port 4, move 5, phase `arrival`, with no
legal game actions. Retry returns the boat to port 0 and keeps the
selected locale. Repeat with other switch directions, including switching
back to both original locales. The original harbor rules have one terminal
outcome. In a game with several endings, run the poor and informed
choices through their respective results.

## Record automated and player evidence

```sh
copy=./path/to/harbor-package
node harness/cli/ga.mjs verify "$copy" --only input,i18n,a11y --json
```

- **Automated browser replays.** The live input witness operates the declared
  pointer and keyboard cases in the default locale. The `i18n` diagnostic
  checks table shape, sampled DOM layout and script, and replay parity. Its
  recognized picker probe can choose one alternate locale from a given
  starting locale. Exercise every required switch direction in play. In
  canvas-only mode, check the rendered words and switches manually. The DOM
  scanner skips `a11y` for a canvas-only manifest and samples DOM text, touch
  targets and one API-driven action for a DOM package.
- **Viewport simulation.** Inspect the opening at desktop 1280×800 and phone
  390×844 in every locale, the open cargo record after Sail, and the result
  and Retry control. Include the narrowest supported width and 200% text
  size. Record zoom, viewport, fonts, locale, seed, action and the string
  as rendered. Have a fluent reader check Arabic letters, number order and
  meaning in the scene. [Native-reader review](native-reader-review.md)
- **Physical device and assistive technology.** Record the actual device,
  OS, browser, assistive technology and versions. Use keyboard and one
  thumb on the relevant devices. With a screen reader, find the language
  picker, pick Arabic, play the same trace, open the full record, read the
  delivered status and retry. Record what was announced, focus changes and
  any mismatch with the text or action. A viewport report covers layout;
  the device record covers the input surface and the assistive technology.

Keep the browser replays, visual samples and physical-device findings with the package. Record defects and matched retests with the same seed, action and layout.

## References

- Bidirectional order and isolates. [Standard Annex #9, version 17.0.0, revision 51](https://www.unicode.org/reports/tr9/tr9-51.html)
- Line-break opportunities. [Standard Annex #14, version 17.0.0, revision 55](https://www.unicode.org/reports/tr14/tr14-55.html)
- Grapheme boundaries. [Standard Annex #29, version 17.0.0, revision 47](https://www.unicode.org/reports/tr29/tr29-47.html)

The annexes are copyrighted publications cited under the [standards publisher’s terms of use](https://www.unicode.org/copyright.html).
