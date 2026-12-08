# Style-pack colors

Use the pack's `ink` on `surface` and `on-accent` on `accent` for text. These pairings reach 4.5:1 across the current eight packs in normal, protan, deutan and tritan projections. The suggested overrides here are for state marks on `surface` and for situations where warning and success appear together. Use `ink` or `on-accent` as appropriate for the accompanying label. The [override file](palette-overrides.json) contains a diff against each pack's roles.

| Pack | Warning mark | Success mark | Pair it with the pack's visual language |
| --- | --- | --- | --- |
| Bold Comic | `#481719` | `#568078` | Notched impact callout and a rounded stamp |
| Cozy Pixel | `#361319` | `#517767` | Two-pixel zigzag and a stacked checkmark |
| Flat Vector | `#5c2217` | `#609183` | Triangle and circle, with short labels |
| Ink and Paper | `#541f17` | `#738470` | Diagonal strike and solid maker's seal |
| Low-Poly Diorama | `#56231b` | `#5f8e77` | Upright sign and a circular floor marker |
| Monochrome Dither | `#4b222a` (existing) | `#70837d` | Coarse diagonal hatch and a solid inset shape |
| Textured Wash | `#601f28` | `#7a8c79` | Hard-edged broken contour and a closed outline |
| Toon 3D | `#541a31` | `#5a8980` | Notched outline and a solid ring |

Use the pack's palette override input when initializing a game. Save the selected pack's object from `palette-overrides.json` as a standalone file, for example `bold-comic-a11y.json`, with the contents `{"danger":"#481719","success":"#568078"}`. Pass `--style bold-comic --style-overrides bold-comic-a11y.json` to `ga init`. Apply the roles to the actual marks the player reads. Canvas, sprite and mesh colors need their own check because a CSS role update may leave those colors untouched.

For a pack audit, build the current gallery with `node harness/cli/ga.mjs styles --serve --json`. Save the printed JSON as the gallery receipt and open the actual samples. Capture `first-desktop-en.png`, `first-desktop-zh-CN.png`, `first-phone-en.png`, `first-phone-zh-CN.png`, `mid-play.png` and `result.png` under `<captures>/<pack-id>/`. Use 1280×800 and 390×844 screenshot pixels. Verify play through a result before recording the capture. Pass an optional directory with the cited reference files as `<pack-id>.jpg` to make side-by-side boards.

```sh
node harness/skills/ga-accessibility/palette-review.mjs <captures> <gallery.json> <new-output-dir> [reference-jpegs]
```

The report records normal and simulated contrast for the current and proposed roles, and writes three simulated versions of each original frame. The three simulations use the authors' published severity-1 matrices in linear sRGB. Look for merged silhouettes, disappearing focus rings and indistinguishable state marks. A palette ratio measures its assigned swatch pair. Judge the meaning and visibility of the full cue in play, and test with affected players when available. [Machado, Oliveira and Fernandes simulation data](https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html)
