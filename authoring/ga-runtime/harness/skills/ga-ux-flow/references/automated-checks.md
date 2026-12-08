# Automated UX checks: thresholds and how to measure them

The [UX contract](../../../kits/schemas/ux-contract.md) documents the shipped attributes, checks
and thresholds. This guide records additional measurement recipes and proposed checks. Severity
labels describe the proposals.

## 0. Shared machinery

**Viewports** (CSS px, DPR in brackets):
`desk1080 1920×1080 [1]`, `desk720 1280×720 [1]`, `wide 2560×1080 [1]`, `4x3 1024×768 [1]`,
`phoneP 390×844 [3]`, `phoneL 844×390 [3]`, `small 360×640 [2]` (smoke only).

**Sampled states.** For each of 2 seeds, play the strong agent and the random agent, and keep
snapshots at step 0, 3, 10, 30, the step before the end, and the ending; plus the first state of
every `phase()` value and the first state after each event kind if the game exposes events in
`state()`. Re-render a snapshot with `G.restore(snap)` and wait two animation frames.
Logic checks may use `?fast=1`; latency, motion and flash checks must not.

**"Visible" element** (same rule as `readability`): `display != none`, `visibility != hidden`,
opacity > 0.05, not inside `[aria-hidden=true]`, rect width and height ≥ 2 px.
**"In viewport"**: rect within `[0, innerWidth] × [0, innerHeight]` with 1 px tolerance.
**"Unobstructed"**: for 5 probe points (centre and the four points inset 20 % from the corners),
`document.elementFromPoint(x, y)` is the element or a descendant; pass if ≥ 4 of 5.

```js
const visible = (el) => { const cs = getComputedStyle(el), r = el.getBoundingClientRect();
  return cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05 &&
    !el.closest('[aria-hidden="true"]') && r.width >= 2 && r.height >= 2; };
const inView = (r) => r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
const unobstructed = (el) => { const r = el.getBoundingClientRect();
  const pts = [[.5,.5],[.2,.2],[.8,.2],[.2,.8],[.8,.8]].map(([fx,fy]) => [r.left + fx*r.width, r.top + fy*r.height]);
  const hits = pts.filter(([x,y]) => { const t = document.elementFromPoint(x, y); return t && (t === el || el.contains(t)); });
  return { ok: hits.length >= 4, coveredBy: pts.map(([x,y]) => document.elementFromPoint(x,y)).find((t) => t && t !== el && !el.contains(t)) }; };
const hash = () => JSON.stringify(window.__GA__.state());   // or a real hash of it
```

**View-side click log** for G3: the kernel records `{t, id}` for every `[data-ga-action]` click,
with `t` in ms since the first interactive frame, into `window.__GA_LOG__`; never in `state()`.

## 2. Baseline checks (G1–G5)

| ID | Check | Threshold | How |
|----|-------|-----------|-----|
| G1 | meaningful non-idle action at t0 | ≥ 1 | after `reset(seed)` and first frame: `legalActions().some(a => !a.idle)` **and** that action's element is visible, in viewport, enabled (`!el.disabled && el.getAttribute('aria-disabled') !== 'true'`), unobstructed, on every viewport. The DOM part matters: an action in the API but under a modal fails |
| G2 | actions visible at start | ≤ 4 | count visible, in-viewport `[data-ga-action]` plus visible `button[disabled]` (disabled options are still read) at t0, per viewport; include the idle action |
| G3 | blind time to first purposeful action | median ≤ 30 s; any > 60 s = P1 | from `playtest.json` `firstPurposefulActionSeconds`, cross-checked with `__GA_LOG__` first non-idle click; definition in onboarding.md |
| G4 | text overlap | 0 | `frameMetrics` in `harness/cli/lib/art.mjs`, run on every sampled state × viewport (today: art shots only) and at text scale 2 (U14) |
| G5 | readability | text ≥ 18 px @1080p, contrast ≥ 4.5:1, nothing off screen | `readability` suite; extend to `phoneP` with ≥ 16 CSS px and to sampled states, not only the first 6 steps |

Use the [opening contract](onboarding.md#the-first-two-actions) for the live
`onboarding` and `copy` probes and the [screenshot review](onboarding.md#first-look-test)
for `firstlook`. Repeat the first-minute path in both locales. Keep readable labels at
the sampled action controls in normal play and check the scene, response and endings
again with text concealed in `notext`.

## 3. Proposed checks (U1–U26)

### Flow and onboarding

**U1 Primary action is the obvious one** (FAIL/WARN). At t0 on every viewport the primary
action (the non-idle action, or `data-ga-primary` if several) is: ≥ 44×44 px; its fill or border
contrast vs the surrounding background ≥ 3:1 (web accessibility criterion 1.4.11; sample the page background at 4 px
outside the rect from a screenshot); and its rect area ≥ every other action's area or it carries
`data-ga-primary` (WARN).

**U2 Options at any decision point** (FAIL). Over all sampled states and viewports, visible
actions ≤ 7 (see the decision-load model in player-flow §2). Report the max and the state.

**U22 First-screen reading load** (WARN > budget, FAIL > 2×). At t0, visible text outside
`[data-ga-action]` and `[data-ga-meter]`: `words = (text.match(/[A-Za-z0-9]+/g)||[]).length`,
`cjk = (text.match(/\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Hangul}/gu)||[]).length`;
budget `words + cjk/2 ≤ 40` (≈ 10 s at 4 words/s; house rule).

**U23 Idle escalation exists** (WARN). From t0, no input for 12 s: some `[data-ga-hint]` became
visible, or the primary action has a running animation (`el.getAnimations().length > 0`), or
its computed style changed (outline/box-shadow). Reduced motion: a static highlight counts.

**U26 Every legal action is reachable now** (FAIL). In every sampled state, each `legalActions()`
id has a visible, in-viewport, unobstructed `[data-ga-action=id]` without any extra click, or
behind at most one `[data-ga-ui]` click (count it; report depth).

### Consequences, risk, limits

**U3 Every action shows its consequence** (FAIL). In every sampled state, each visible non-idle
action has a visible `[data-ga-preview]` descendant (or `aria-describedby` target) whose text
contains a digit or a declared qualitative band (`低|中|高|low|medium|high`). No hover: read it
without moving the pointer, and on `phoneP`.

**U4 Previews are honest** (FAIL). For each visible non-idle action in each sampled state:
```js
const G = window.__GA__, snap = G.snapshot();
const read = () => Object.fromEntries([...document.querySelectorAll('[data-ga-meter]')]
  .map((m) => [m.dataset.gaMeter, m.dataset.gaMeter.split('.').reduce((o, k) => o?.[k], G.state())]));
const before = read(); G.step(id); const after = read(); const lost = G.status() === 'lost'; G.restore(snap);
```
For every meter whose `|after − before| ≥ max(0.5, 2 % of (max − min))`: the action's preview must
have `[data-ga-delta=<key>]` with `|shown − actual| ≤ max(0.5, 5 % |actual|)`, or a range that
contains `actual`. Exempt effects declared random in `flow.md` §7 (then a range or band is
required). This catches "关门谢客" (confidence −30, shown nothing) and the unpriced fire sale.

**U5 Heavy and fatal actions are treated** (FAIL). Using U4's diff, an action is heavy if a
threshold meter moves ≥ 20 % of its range or ≥ 50 % of the remaining distance to its threshold,
fatal if `lost` becomes true. Then: it must carry `data-ga-risk` of at least that class, and a
real click (`page.click`) must either (a) not change `hash()` and reveal a `[data-ga-ui=confirm]`
that, when clicked, commits; or (b) commit and reveal a visible `[data-ga-ui=undo]` that restores
`hash()` exactly. Fatal requires (a). Also FAIL if `data-ga-risk` is on > 30 % of all actions
(confirm fatigue; house rule).

**U6 Limits are disclosed before first use** (FAIL). While playing sampled episodes: after
stepping action A, if no action with A's id prefix (id without a trailing `-\d+`) is legal any
more while `phase()` and the turn counter are unchanged and the idle action was not taken, then
the element of A, **before** the click, must have had `[data-ga-limit]` or text matching
`/\d+\s*\/\s*\d+|还可|剩|仅|left|once|per (day|turn)|每(天|日|回合)/i`. WARN if the button vanished
instead of staying disabled with a reason.

### State visibility and failure

**U9 Warning before failure** (FAIL). Run ≥ 10 losing episodes (random, idle, misconception
agents, 2 seeds) at real render speed (wait 2 frames after each step). For each loss, find the
meter(s) that crossed `data-ga-threshold` on the `data-ga-fail` side at the losing step. In the
state **before the last player decision**, that meter must have `data-ga-level="danger"` (or
`caution` if the losing step was a confirmed fatal action) and a visible non-colour cue (icon or
text inside the meter changed vs `ok`). Target 100 % of losses. Losses with no meter at all
(e.g. a hidden counter) FAIL outright. This is the "confidence meter without warning" gap.

**U20 Loss cause is named** (FAIL). On every `lost` ending: a visible `[data-ga-cause]` whose text
contains the visible label of the meter found in U9 (label = the meter's own text minus digits).

**U21 Retry is cheap** (FAIL). On each ending, the replay action is visible, in viewport (the
bank-run modal clipped it at 1280×720) and unobstructed; clicking it gives `status()==='playing'`
and an enabled non-idle action within 3 s.

**U12 Non-text contrast** (FAIL). For each `[data-ga-meter]` without a visible number inside
it: the fill vs track colour ≥ 3:1 (read `backgroundColor` of `[data-ga-fill]` and the meter; for
canvas meters sample the screenshot at fill and track centres). Threshold marks vs the track
≥ 3:1. web accessibility criterion 1.4.11.

**U13 No colour-only state** (FAIL). For each meter, capture `ok` and `danger` renders (from
U9 episodes); `innerText` or the set of child `svg/img/[data-icon]` must differ — not only
computed colours. Same for actions with and without `data-ga-risk`. Additionally WARN when, under
`Emulation.setEmulatedVisionDeficiency` (`deuteranopia`, `protanopia`), the danger and normal
button fills have luminance contrast < 1.5:1 (house rule).

### Layout

**U24 HUD share** (WARN > 30 %, FAIL > 45 %, house rule). At `desk1080` and `desk720`:
`1 − visibleWorldArea / viewportArea`, using visible world area sampled on a grid.

**U14 Text scale 150 % and 200 %** (FAIL). Load with `?textScale=1.5` and `=2` at `desk1080`
and `phoneP`; re-run G4, U8 (panels may scroll vertically inside themselves; the page may not
scroll horizontally) and U3. Confirm the scale applied: median computed `font-size` of visible
text ≥ 1.4× / 1.9× the default run. web accessibility criterion 1.4.4, platform criterion 101.

**U17 Consistency** (WARN; FAIL for the turn button). Across sampled play states at `desk1080`:
the idle action's centre moves ≤ 4 px (FAIL if > 24 px); `[data-ga-hud=status]` elements move
≤ 4 px; actions sharing an id prefix share `font-size`, `height` (±2 px) and `className`.

### Input and feel

**U15 Keyboard, focus, announcements** (FAIL). Press Tab up to 100 times, recording
`document.activeElement`: the focused set must include every visible enabled action; each focused
action must show a focus indicator (computed `outline-style != none` with width ≥ 2 px, or a
`box-shadow` different from the unfocused one) and be unobstructed (web accessibility criterion 2.4.7, 2.4.11); Enter on
a focused action must change `hash()`. After a step that produces a toast, its text must be
inside an `[aria-live]` or `[role=status|alert]` region (web accessibility criterion 4.1.3). Each action's accessible
name contains its visible label (2.5.3: compare `el.innerText` first line with the computed name
via `page.accessibility.snapshot()` or `aria-label`).

**U16 Pointer cancellation** (FAIL). On a visible action: `page.mouse.move(centre)`,
`page.mouse.down()`, move 200 px outside the element, `page.mouse.up()`; `hash()` must be
unchanged. web accessibility criterion 2.5.2.

**U19 Animation never blocks input** (FAIL). Click action A, wait 50 ms, click a visible enabled
non-idle action B (from the new `legalActions()`); within 300 ms `hash()` must reflect B. A
disabled or input-swallowing overlay during resolve FAILs (confirm steps excepted).

**U10 Reduced motion respected** (FAIL). `page.emulateMedia({ reducedMotion: 'reduce' })` (and
`?reducedMotion=1`); drive the misconception agent into the climax events. (a)
`document.getAnimations()` must contain no running animation whose keyframes change
`transform`, `translate`, `scale`, `rotate`, `left` or `top` on a visible element; (b) global
shake: downscale consecutive frames (CDP `Page.startScreencast` or the world canvas) to 160×90
grey, find the integer shift in [−4, 4]² minimising the sum of absolute differences over the
image; a non-zero best shift on ≥ 3 consecutive frames = shake = FAIL.

**U11 Flash rate** (FAIL). Real speed during the 3 biggest events (drive agents there), capture
frames with CDP `Page.startScreencast` (`everyNthFrame: 1`) with timestamps. Per frame, relative
luminance (the relative-luminance formula) averaged over a 32×18 grid. Per cell, a *flash* is a pair of opposing
changes each ≥ 0.10 where the darker side is < 0.80. Mark cells with > 3 flashes in any 1 s
window; FAIL if marked cells cover ≥ 11.1 % of the viewport at once (341×256 of 1024×768, the web accessibility standard
2.3.1). Separately mark saturated-red transitions (pixels with R/(R+G+B) ≥ 0.8 — the exact
red-flash formula in the accessibility standard’s definition was not verified here). This is an estimate, not a
certified photosensitivity test; screencast frame rates under 60 fps can miss flashes, so also
FAIL any CSS/JS flash effect whose declared period is < 333 ms.

### Heuristic (WARN only)

**U25 Saliency of the primary action.** t0 screenshot → 1/8 scale → Gaussian blur σ = 1 px at
that scale → per 4×4-pixel tile, |tile luminance − mean of its 5×5 tile neighbourhood| + 0.5 ×
saturation. The primary action's rect (or its world hotspot) must intersect the top 10 % of
tiles. Use the tile check as a proxy for visual grouping, then confirm by eye.

## 4. Threshold summary

| ID | Threshold | Severity | Source |
|----|-----------|----------|--------|
| G1 | ≥ 1 non-idle action visible, enabled, unobstructed at t0 | FAIL | baseline check |
| G2 | ≤ 4 visible actions at t0 | FAIL | baseline check; Cowan 2001 (~4 chunks) |
| G3 | median TTFPA ≤ 30 s | FAIL | baseline check; ga-game-design |
| G4 | 0 overlaps | FAIL | baseline check |
| G5 | ≥ 18 px @1080p, ≥ 4.5:1 | FAIL | harness; web accessibility criterion 1.4.3; platform criterion 101 |
| U1 | primary ≥ 44 px, ≥ 3:1 vs surroundings | FAIL/WARN | web accessibility criterion 2.5.5, 1.4.11 |
| U2 | ≤ 7 visible actions anywhere | FAIL | house decision-load rule |
| U3 | preview on 100 % of non-idle actions | FAIL | hud-ui §3 |
| U4 | shown delta within max(0.5, 5 %) | FAIL | hud-ui §3 |
| U5 | heavy ≥ 20 % range → confirm or undo; fatal → confirm | FAIL | house rule; web accessibility criterion 3.3.4 logic |
| U6 | limits shown before first use | FAIL | playtest evidence |
| U9 | 100 % of losses preceded by a danger state | FAIL | hud-ui §6 |
| U10 | no transform motion / shake under reduced motion | FAIL | web accessibility criterion 2.3.3, browser API documentation |
| U11 | ≤ 3 flashes/s over ≥ 11.1 % area | FAIL | web accessibility criterion 2.3.1 |
| U12 | meter fill/track ≥ 3:1 | FAIL | web accessibility criterion 1.4.11 |
| U13 | state differs by more than colour | FAIL | web accessibility criterion 1.4.1, game guidance basic |
| U14 | 0 overlap/overflow at 150 % and 200 % | FAIL | web accessibility criterion 1.4.4, platform criterion 101 |
| U15 | all actions by keyboard, focus visible, live regions | FAIL | web accessibility criterion 2.1.1, 2.4.7, 2.4.11, 4.1.3 |
| U16 | no commit on pointer down | FAIL | web accessibility criterion 2.5.2 |
| U17 | turn button moves ≤ 24 px (WARN > 4 px) | FAIL/WARN | web accessibility criterion 3.2.3/3.2.4 and pointing time |
| U19 | input accepted during resolve within 300 ms | FAIL | game-feel §1 |
| U20 | cause line names the crossed meter | FAIL | ga-game-design |
| U21 | replay visible; playing again ≤ 3 s | FAIL | house rule |
| U22 | ≤ 40 words-equivalent at t0 | WARN/FAIL | house rule; Brysbaert 2019 |
| U23 | hint or highlight after 12 s idle | WARN | house rule |
| U24 | HUD ≤ 30 % (FAIL > 45 %) | WARN/FAIL | house rule; bank-run review |
| U25 | primary in top-10 % salient tiles | WARN | heuristic |
| U26 | every legal action reachable, ≤ 1 UI click deep | FAIL | player-flow §2 |

## 5. Where they fit

- New suite `ux` in `harness/cli/lib/suites.mjs`: G1, G2, U1–U6, U9, U12–U17, U20–U22, U24, U26
  (deterministic, `?fast=1` where possible).
- New suite `feel`: U10, U11, U19, U23, U25 (real speed, more time).
- Extend `readability` to the phone viewport and sampled states (G5), and run
  `frameMetrics` overlap over the same sample (G4).
- `blind`: read G3 from `playtest.json` and `__GA_LOG__`; P1 if any tester > 60 s.
- Thresholds go into `DEFAULTS.thresholds` in `harness/cli/lib/runtime.mjs`. Today a game's `ga.json`
  `thresholds` override the defaults in either direction; for UX thresholds, accept only
  tightening (Principle 3: the builder cannot override code verdicts).
