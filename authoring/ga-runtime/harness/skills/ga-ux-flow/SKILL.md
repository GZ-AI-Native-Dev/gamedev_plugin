---
name: ga-ux-flow
description: Design and check the player experience of a Game-Anything game at studio level - screen state diagram, core-loop interaction cost (pointing-time model, choice-time model), spatial and information flow, first 30 s / 1 min / 5 min onboarding, HUD hierarchy with consequence previews and warnings before failure, responsive layouts and touch targets, game feel (latency, anticipation-impact-settle, shake, hit-stop, flash limits) and web accessibility standard version 2.2 / game accessibility guidance. Writes design/flow.md and runs the UX review and usability test. Not for game rules or the knowledge-mechanic mapping (ga-game-design), the visual style (ga-art-direction) or code structure (ga-build).
---

# UX flow, onboarding, HUD and feel

Show action costs and use limits before the player commits. Warn before a meter reaches a
failure threshold and keep the warning, HUD and replay button visible on a 390×844 screen.
Time the first purposeful action with a newcomer and check it against the first-minute design.

Inputs: `design/design.md` (core loop, first minute, beats), `design/levels.json` if present,
`requirements.json`. Output: `design/flow.md` (template: `references/flow-doc-template.md`).
After the build: the UX review (`references/review-and-testing.md`) and the measurements in
`references/automated-checks.md`.

## When

| Stage | Do |
|-------|----|
| 6 Art, audio and UX | write `design/flow.md` from the approved game and level designs. Specify every screen, action, meter and feedback state. |
| 7 Build | build to the DOM contract in `flow.md` §11; self-run the checks in `references/automated-checks.md` |
| after 7b, before 8 | UX pass: walk the review checklist at 1920×1080, 1280×720, 390×844 and 844×390; fix every P0–P2 |
| 9 Blind play / 10 Repair | read `playtest.json` with the severity rules here; route each issue to the flow.md section that owns it |

## Procedure

1. **Screens and states.** List every screen and every state inside play (awaiting input,
   resolving, interrupt event, decision modal, summary, win, lose, pause/settings). Draw the
   state diagram; give every transition its trigger and what is shown. No dead ends, ≤ 1 click
   from an ending to a new run, never more than one modal on top of play.
   → `references/player-flow.md` §1
2. **Core path cost.** For every core action count clicks, keys, pointer travel, options on
   screen and words to read. Core action = 1 click or 1 key; anything done more than once per
   turn ≤ 2. Use pointing-time model to place and size, choice-time model to cap the options in view. → §2
3. **Spatial flow** (games with a world): where the eye lands first, how light, value contrast,
   motion, leading lines and landmarks pull it to the one thing to do now. → §3
4. **Information flow.** Per moment: what the player must know (goal, options, cost, risk,
   what just happened and why, what comes next), where it shows, in which form, and when.
   Information arrives at least one decision before the decision that needs it. → §4
5. **Onboarding script.** Second-by-second first minute, then the first five minutes beat by
   beat. State the goal, prompt the first action on the world object, confirm what changed
   after the click, then prompt the next action. Keep a readable label at the point of action
   in normal play. Run the five-second screenshot test and watch a newcomer attempt the first
   action. Use the [first-minute kit](kit/README.md) to attach the script to real actions.
   → `references/onboarding.md`
6. **HUD and action spec.** Tier every element; every action button shows its consequence
   before the click; classify actions as routine / heavy / fatal and apply the confirm-or-undo
   rule; every meter has a number, its limit, a threshold mark and a warning state.
   → `references/hud-ui.md`
7. **Layouts.** The world fills the screen and actions are hotspots on world objects; the HUD is
   two thin bands; no side panels or card columns (`world` suite). One layout per aspect class
   (21:9, 16:9, 4:3, phone portrait, phone landscape); the world stays ≥ 50% of a phone screen; touch targets ≥ 44×44 CSS px. Use either required locale without shrinking type below the readability budget or covering
   the scene. → `references/hud-ui.md` §8–10
8. **Feel spec.** For every event: visual answer, sound, motion, its duration and its
   reduced-motion variant; latency and flash limits. → `references/game-feel.md`
9. **Accessibility baseline.** The web accessibility standard version 2.2 and game guidance items that apply, how each is met.
   → `references/accessibility.md`
10. **Check, review, test.** Run the automatable checks, walk the UX lead checklist, run a
    think-aloud test or read the blind playtest with the severity scale.
    → `references/automated-checks.md`, `references/review-and-testing.md`

## Localized interaction

Declare `zh-CN` and `en` in `ga.json.i18n` and keep matching keys in `game/i18n/`.
Localize controls, goals, action previews, meter labels, prompts, captions, aria labels and result
screens together. Keep action IDs and meter paths stable across locales. Each `?lang=` value
selects the entire game and updates the document language. Walk both layouts on the supported
viewports through opening, pressure, loss, win and retry, testing wrapping, focus and touch
targets. Test the smallest supported phone width, including clipping and whether localized
labels obscure a target. When the player can switch languages from within play, verify that the
same run, decision and legal actions survive the switch. Exercise that control during text-hidden
play by its visible symbol. Run `npx ga validate <dir> --only i18n,ux,readability` for focused checks.

For a conditional deadline loss, show the remaining time and unmet requirement before the final
decision, then name the actual bottleneck in the ending. In the flow spec, record the exact
deadline and target and save pre-loss and ending evidence. The current machine loss check
expects a declared meter crossing. Preserve its warning and cause checks when testing a
compound failure.

## Non-negotiables (each is measured somewhere in `references/automated-checks.md`)

- A meaningful non-idle action is visible, enabled and unobstructed at t0, on every viewport.
- At most 4 actions visible at the start; at most 7 in view at any decision point.
- First purposeful action within 30 s for a blind first-time player.
- Every action shows its cost or consequence on its face (no hover needed), and the shown numbers
  equal what the rules then apply. Limits ("1 left today") are on the button before first use.
- A heavy action (moves a fail meter by ≥ 20 % of its range) is marked and needs confirm-in-place
  or offers undo; a fatal action always states the outcome and asks.
- Every meter that can lose the game shows value, limit and threshold, and warns at least one
  decision before failure, by more than colour.
- Input acknowledged within 100 ms; the world's answer to an action never blocks the next input.
- No text overlap; text ≥ 18 px at 1080p, contrast ≥ 4.5:1 (UI parts and meter fills ≥ 3:1).
- No horizontal overflow and all critical HUD and actions inside the viewport at 390×844,
  844×390, 1024×768, 1280×720, 1920×1080 and 2560×1080.
- Nothing flashes more than 3 times per second; shake and large motion off under reduced motion.
- Every action works by keyboard and by touch; nothing is hover-only, hold-only or drag-only.

## References

| File | Holds |
|------|-------|
| `references/player-flow.md` | screen state diagram, interaction cost with pointing-time and choice-time estimates, spatial flow, information flow |
| `references/onboarding.md` | first 30 s / 1 min / 5 min, teach by doing, Norman, progressive disclosure, non-blocking tutorials, measuring time to first purposeful action |
| `references/hud-ui.md` | hierarchy, diegetic taxonomy, consequence preview, confirm/undo rules, error prevention, state visibility, consistency, grids, responsive layouts, touch |
| `references/game-feel.md` | latency budget, anticipation-impact-settle, shake, hit-stop, flashing, sound, easing, juice budget |
| `references/accessibility.md` | web accessibility standard version 2.2 items for web games, game guidance basic/intermediate, colour-blind signalling, motion, text scaling, remapping |
| `references/flow-doc-template.md` | the `design/flow.md` template with a worked excerpt |
| `references/automated-checks.md` | current gates and proposed checks: thresholds and exactly how to measure them from DOM and screenshots |
| `references/review-and-testing.md` | UX lead checklist, anti-patterns, usability-test protocol, severity scale |
| `references/sources.md` | every source, what it supports, verification status |

Numbers marked **house rule** are this harness's defaults, not published standards; change
them only with playtest evidence. Numbers with a source are listed in `references/sources.md`.
