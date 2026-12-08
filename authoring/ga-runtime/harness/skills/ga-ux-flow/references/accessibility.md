# Accessibility

Use [version 2.2 of the web accessibility standard](https://www.w3.org/TR/WCAG22/) and the
game accessibility checklist. Target level AA for all UI and the selected AAA checks below.
Meet the applicable basic game checks and the intermediate checks listed.

## Web accessibility criteria

| SC | Level | Requirement (paraphrased) | In a Game-Anything game | Checked by |
|----|-------|---------------------------|-------------------------|------------|
| 1.3.4 Orientation | AA | do not lock to one orientation | portrait and landscape layouts both work | U8 at 390×844 and 844×390 |
| 1.4.1 Use of Color | A | colour is not the only means of conveying information | danger, risk grade, meter state also carry icon/text/shape | U13 |
| 1.4.3 Contrast (Minimum) | AA | text ≥ 4.5:1 (large text 3:1) | harness uses 4.5:1 for all text | `readability` |
| 1.4.4 Resize Text | AA | text resizable to 200 % without loss | in-game text size setting up to 200 % | U14 |
| 1.4.10 Reflow | AA | no 2-D scrolling at 320 CSS px width | UI text and controls reflow; the world may letterbox (games are named as 2-D content) | U8 |
| 1.4.11 Non-text Contrast | AA | UI components and needed graphics ≥ 3:1 | button borders/fills, meter fill vs track, threshold marks | U12 |
| 1.4.12 Text Spacing | AA | no loss when spacing is increased | do not clip text in fixed-height boxes | U14 |
| 2.1.1 Keyboard | A | all functionality by keyboard | every `[data-ga-action]` focusable and activatable | U15 |
| 2.2.1 Timing Adjustable | A | time limits adjustable (e.g. extend with ≥ 20 s warning) unless real-time essential | turn-based: no time limits; real-time: speed setting | review |
| 2.2.2 Pause, Stop, Hide | A | moving content lasting > 5 s can be paused | pause state; background animation can be turned off | review |
| 2.3.1 Three Flashes or Below Threshold | A | ≤ 3 flashes per second or below thresholds | see game-feel §5 | U11 |
| 2.3.3 Animation from Interactions | AAA | interaction-triggered motion can be disabled | reduced-motion setting + media query | U10 |
| 2.4.7 Focus Visible | AA | keyboard focus visible | focus ring on every action | U15 |
| 2.4.11 Focus Not Obscured (Minimum) | AA | focused item not fully hidden by author content | toasts/sheets never cover the focused action | U15 |
| 2.5.2 Pointer Cancellation | A | no action on down-event (or abort/undo) | commit on click/pointerup | U16 |
| 2.5.3 Label in Name | A | accessible name contains the visible label | button text = its name; previews in `aria-describedby` | U15 |
| 2.5.7 Dragging Movements | AA | dragging has a single-pointer alternative | every drag has buttons | review |
| 2.5.8 Target Size (Minimum) | AA | ≥ 24×24 CSS px or spaced | hard floor | U7 |
| 2.5.5 Target Size (Enhanced) | AAA | ≥ 44×44 CSS px | harness target for every action | U7 |
| 3.2.3 / 3.2.4 Consistent Navigation / Identification | AA | same order, same names | persistent controls fixed; one name per function | U17 |
| 3.3.4 Error Prevention (Legal, Financial, Data) | AA | reversible, checked or confirmed | apply the logic to meta-irreversible actions (restart, delete progress) | hud-ui §4 |
| 4.1.3 Status Messages | AA | status messages reach assistive tech without focus | toasts and warnings in an `aria-live="polite"` region; loss-critical warnings `role="alert"` | U15 |

## Game accessibility checks

**Basic** (all that apply to a 2D browser game):
- Motor: "Allow controls to be remapped / reconfigured"; "Ensure interactive elements / virtual
  controls are large and well spaced, particularly on small or touch screens"; "Ensure that all
  areas of the user interface can be accessed using the same input method as the gameplay";
  "Ensure controls are as simple as possible, or provide a simpler alternative"; "Include an
  option to adjust the game speed" (real-time games).
- Cognitive: "Avoid flickering images and repetitive patterns"; "Allow players to progress
  through text prompts at their own pace"; "Include interactive tutorials"; "Use simple clear
  language"; "Allow the game to be started without the need to navigate through multiple levels
  of menus"; "Use an easily readable default font size"; "Use simple clear text formatting".
- Vision: "Provide high contrast between text/UI and background"; "Ensure no essential
  information is conveyed by a fixed colour alone".
- Hearing: "Ensure no essential information is conveyed by sounds alone"; "Provide separate
  volume controls or mutes for effects, speech and background / music"; subtitles for any speech.
- General: "Ensure that all settings are saved/remembered"; "Provide details of accessibility
  features in-game"; "Offer a wide choice of difficulty levels" (at least: a gentler mode that
  keeps the knowledge rule decisive).

**Intermediate** (the ones a browser learning game should meet):
- "Include a means of practicing without failure, such as a practice level or sandbox mode"
  (the undo / practice day, onboarding.md).
- "Indicate / allow reminder of controls during gameplay"; "Indicate / allow reminder of
  current objectives during gameplay"; "Include contextual in-game help / guidance / tips".
- "Give a clear indication that interactive elements are interactive".
- "Ensure sound / music choices for each key objects / events are distinct from each other".
- "Provide an option to turn off / hide background movement".
- "Avoid placing essential temporary information outside the player's eye-line" (toasts near
  the decision, not in a far corner).
- "Allow interfaces to be resized"; "Provide a choice of text colour, low/high contrast choice
  as a minimum".
- "Avoid / provide alternatives to requiring buttons to be held down"; "Avoid repeated inputs
  (button-mashing/quick time events)"; "Make interactive elements that require accuracy (eg.
  cursor/touch controlled menu options) stationary"; "Support more than one input device".
- "If using a long overarching narrative, provide summaries of progress" (day summary).
- "Include some people with impairments amongst play-testing participants".

## Text size and scaling

- Harness floor: 18 px at 1080p. This equals platform criterion 101's PC minimum (18 px at 1080p; console
  26 px). That criterion measures **body height** (lowest descender to highest ascender in pixels), while
  the harness measures CSS `font-size`; for most fonts the rendered body height is close to but
  not identical to the font-size, so measure a screenshot when you are near the limit.
- Phones: ≥ 16 CSS px body (house rule; mobile platform reference: default body 17 pt, minimum 11 pt).
- Text scaling to 200 % without loss of content or function (web accessibility criterion 1.4.4; platform criterion 101 asks for
  200 % of the minimum size, scrolling in at most one direction). Implement with a root
  `--text-scale` variable and `rem`/`calc` sizes; at 200 % panels may scroll vertically, never
  horizontally, and the status strip may wrap but not hide.
- Line length ≤ 80 characters, ≤ 40 for Chinese/Japanese/Korean; line spacing ≥ 1.5 in text
  blocks (platform criterion 101).
- Sentence case for running text (platform criterion 101); one sans-serif option at least.

## Colour-blind safe signalling

About 1 in 12 men (8 %) and 1 in 200 women have a colour vision deficiency, most commonly
red–green (Colour Blind Awareness). Rules:
- **Never colour alone** (web accessibility criterion 1.4.1, game guidance basic): every state pair (safe/danger, good/bad loan,
  enabled/disabled) differs by text, icon or shape too.
- **Red vs green is the worst pair**; if used, also separate them in lightness (≥ 3:1 between
  the two fills, house rule) so they survive greyscale.
- Prefer blue/orange for binary good/bad when a hue pair is needed; reserve one danger hue.
- Test with a deficiency simulation: the CDP command `Emulation.setEmulatedVisionDeficiency`
  (types `achromatopsia`, `deuteranopia`, `protanopia`, `tritanopia`, `blurredVision`,
  `reducedContrast`; defined in the protocol types shipped with the declared browser automation package)
  from a test script via `page.context().newCDPSession(page)`.

## Reduced motion

- Honour `@media (prefers-reduced-motion: reduce)` and an in-game toggle that defaults to the
  OS setting; mapping in game-feel §8.
- web accessibility criterion 2.3.3: interaction-triggered motion can be disabled unless essential; colour, blur and
  opacity changes do not count as motion animation.
- Vestibular triggers: scaling and panning large objects, parallax, camera shake (browser API documentation, the web accessibility standard).

## Input and remapping

- Every action is a native `<button>` (or has `role="button"`, `tabindex="0"`, Enter/Space
  handlers). Tab order follows visual order: world hotspots → decision panel → turn button.
- Keyboard shortcuts for core actions (1 key each), shown on the button, **remappable** in
  settings (game guidance basic), saved.
- No simultaneous keys, no holds, no rapid repetition; for real-time games a speed setting.
- Touch: everything reachable with one finger and taps only; no hover-only information.
- Esc opens pause; focus returns to where it was when a modal closes.

## Settings panel (minimum)

Text size (100 / 150 / 200 %), reduced motion (follows OS by default), screen shake on/off,
high-contrast mode, sound effects and music volume, key bindings, game speed (real-time only).
All saved in `localStorage` (wrapped in try/catch) and applied before the first frame.
