# HUD and UI

## Review the moment before commitment

Pause a replay before a player routes a parcel to the wrong belt. The rejection cause should be
visible at the belt, the remaining queue at the loading point and the next action on its object.
At phone size, check that a long locale string leaves the parcel and target visible. Send the
same input from keyboard and touch and compare the action ID.

## 1. Information hierarchy

Three tiers. Every HUD element gets one in `flow.md` §6.

| Tier | Contains | Visual weight | Where |
|------|----------|---------------|-------|
| **1 – act now** | the decision in front of the player, its actions with previews, any meter in warning | largest type (≥ 1.33× body), highest contrast, the only motion | next to the object of the decision, centre-low of the attention area |
| **2 – status** | resources, meters not in warning, turn/day, goal line | body size, steady | one stable strip (top or side); never moves |
| **3 – reference** | log, ledger, rule notes, settings | smaller (still ≥ 18 px at 1080p), lower contrast allowed down to 4.5:1 | collapsible, one click away |

House rules: at most 3 text sizes plus one display size per screen; HUD panels take ≤ 30 % of a
16:9 screen in play (the bank-run review measured ~40 % of 1280×720 as text panels and called the
game "tidy, not refined"); the world stays the largest region on every layout, phones included.
A meter moves from tier 2 to tier 1 when it enters warning, not before.

Verify with the blur test (player-flow §3): blurred, tier 1 must still stand out.

## 2. Where the UI lives: diegetic, non-diegetic, spatial, meta

Fagerholt & Lorentzon (2009) classify game UI by two questions, is it part of the fiction and
is it in the game space:

| Type | In fiction | In space | Example |
|------|-----------|----------|---------|
| Diegetic | yes | yes | vault shelves emptying, a crowd at the window, a "暂停营业" sign |
| Non-diegetic | no | no | the classic HUD bar, numbers, buttons |
| Spatial | no | yes | an outline on a selectable customer, a reach overlay on tiles |
| Meta | yes | no | a newspaper headline banner over the screen, blood on the screen edge |

For learning games use them in pairs: **diegetic first, non-diegetic for the exact value.** The
world shows the bank run (crowd, faces), the meter shows confidence 33/100 with its threshold.
Diegetic alone is ambiguous; numbers alone do not teach (ga-game-design: world first, numbers
second, words last).

## 3. Preview of consequences (feedforward)

The cost of an action is shown **on the action, before the click, without hover**: touch has no
hover, and a blind tester who has to hover to find costs reports them as hidden.

Button anatomy (two lines):

```
[ 关门谢客 ]                      ← verb + object
  信心 −30 · 门外人群变多 ⚠        ← the deltas on visible meters, then the main world effect
```

- Deltas use the same names and icons as the meters they change, with sign and number:
  `现金 +8 · 资本 −2`. Uncertain outcomes show a range or a band: `资本 −5…−20`,
  `违约风险 高 (约 55 %)`.
- Limits are part of the preview: `今天还可 1 次`, `1/1`. Never let the player discover a limit
  by the button vanishing (bank-run: bonds and rate changes).
- Delayed effects are previews too: `每晚利息 −9.1`.
- **Ghost preview on the meter**: on hover/focus/press of an action, the affected meter draws
  the after-value as a hatched segment. Desktop bonus; the text preview is the requirement.
- **Honesty**: for deterministic immediate effects, the shown number equals what `step` applies
  (checked by snapshot → step → diff → restore; see automated-checks U3).
- Keep labels short: verb first; the preview line ≤ 3 items.

## 4. Heavy, fatal and irreversible actions

Classify every action in the action catalogue (`flow.md` §7):

| Class | Definition (house rule) | Required treatment |
|-------|-------------------------|--------------------|
| **routine** | small or easily reversed effects | 1 click, no confirm (confirming routine actions trains players to click through confirms) |
| **heavy** | moves a meter that can end the game by ≥ 20 % of its range, or ≥ 50 % of the remaining distance to its threshold, or spends a once-per-turn resource | cost on the button + danger signifier (icon and colour) + **either** confirm-in-place (the button becomes "确认？信心 −30" for 3 s; second click commits) **or** undo until the end of the turn |
| **fatal** | can end the run immediately or makes the loss certain | always confirm, stating the outcome in words ("这会让信心归零，银行倒闭"); focus starts on the safe choice; Enter does not confirm by default |
| **meta-irreversible** | restart, abandon run, reset settings, delete progress | confirm dialog with what will be lost; follows web accessibility criterion 3.3.4 logic (reversible, checked, or confirmed) |

Rules:
- **Undo beats confirm** for learning games: experimentation is how players learn. The Game
  API's `snapshot()`/`restore()` make a per-turn undo cheap. If undo would break the lesson
  (the point is that you cannot take back a bank run), say so on the button instead.
- Never place heavy/fatal actions adjacent (< 8 px) to a routine one, or where a routine one sat
  a moment ago (player-flow §2).
- Commit on pointer **up**, not down (web accessibility criterion 2.5.2), so a slip can be dragged off and aborted.
- Confirm dialogs name the action as a verb ("关门", "取消") — never "OK / Cancel" alone.

## 5. Error prevention and recovery

Prevent mistakes before a player commits.
- **Constraints**: impossible actions are disabled with the reason, not hidden.
- **Good defaults**: the safe, common choice is the default focus.
- **Forcing order**: the end-of-turn button warns if something consequential is pending
  ("打烊（3 人没办完，信心 −15）") — the bank-run tester lost on exactly this button.

Recovery (heuristic 9):
- Every bad outcome shows **what happened, why (the rule), and the decision that caused it**,
  at the moment it happens, in the world first.
- A loss costs ≤ 1 click and ≤ 3 s to retry (house rule); the end screen shows what would have
  helped, in one line.
- Partial recovery paths exist before total failure (the central bank before the doors close).

## 6. State visibility: meters, thresholds, warnings

A meter that can end the game shows:

1. **Value as a number** and **its scale** (`信心 33 / 100`).
2. **The threshold** where things go wrong, drawn on the bar, with the number (`储备线 25`).
3. **Trend**: the change since last turn (`▼ 9`) and, when known, the forecast (`明晚 −9.1`).
4. **Warning states**, at least two:
   - *caution*: within 25 % of the range from the threshold, or within two turns at the current
     trend (house rule);
   - *danger*: the next likely event or one more routine action crosses it.
   Warnings use redundant channels: colour **and** icon **and** text (`⚠ 信心危险`), plus a sound
   on entering the state; motion (pulse) only if reduced motion is off.
5. **Warning before failure**: the player must see the danger state at least one decision
   before the run can be lost through it. A fail that skips straight from "fine" to "lost" is a
   P1 (the player cannot tell why they lost from the screen).

No hidden timers, hidden counters or hidden limits that decide outcomes. If something counts
down, it is on screen.

Meters must also meet web accessibility criterion 1.4.11: fill vs track ≥ 3:1, unless the value is also shown as text.

## 7. Consistency

- One verb = one label = one icon everywhere (web accessibility criterion 3.2.4 Consistent Identification).
- Persistent controls keep their position across turns (web accessibility criterion 3.2.3 spirit; also motor memory).
- Colour semantics are global: one hue family for positive/safe, one for danger, one for
  "interactive". Danger colour is never decoration.
- The same kind of event always produces the same kind of feedback (sound, motion) — distinct
  sounds per key event (game guidance intermediate).
- Numbers keep one format (decimals, units) across HUD, previews and ledgers, so they can be
  compared and they reconcile (the bank-run end-screen totals did not reconcile with capital).

## 8. Layout grid

- Base unit 8 px (4 px for tight spacing) — house convention; spacing, paddings and sizes are
  multiples.
- Safe margins: ≥ 16 px on phones, ≥ 24 px on desktop; respect `env(safe-area-inset-*)` on
  notched phones (browser API documentation) with `viewport-fit=cover`.
- Fixed regions, each with a declared owner: **world**, **status strip** (tier 2), **decision
  panel** (tier 1), **reference** (tier 3), **toast lane** (never over world focus or decision
  panel).
- Content never pushes the status strip: a growing card (three clue chips) scrolls inside its
  own region or wraps, it does not overlap the header (bank-run 390×844).
- Use CSS grid with named areas per layout; size type with `clamp()`; use `dvh` rather than
  `vh` on mobile.

## 9. Responsive layouts

Design by aspect class, then check at concrete sizes. Required test sizes (CSS px):
`2560×1080` (21:9), `1920×1080` and `1280×720` (16:9), `1440×900` (16:10), `1024×768` (4:3),
`390×844` (phone portrait), `844×390` (phone landscape), `360×640` (small Android, smoke test).

| Class | Layout | Rules |
|-------|--------|-------|
| 21:9 (aspect ≥ 2.1) | world widens; HUD stays inside a central 16:9 safe column, or pins to the column's edges | do not stretch panels to the far corners; eyes and pointer travel too far |
| 16:9 / 16:10 | world left 65–70 %, decision panel right 30–35 %, status strip top | no page scroll |
| 4:3 | panel narrower (≥ 320 px) or moves below the world; world ≥ 55 % of the height | check that previews still fit on buttons |
| Phone portrait | world top 40–55 % of height, status strip above it in one row, decision sheet below in the thumb area, actions full width | world is drawn (bank-run drew no lobby at 390×844); critical meters always visible; sheet scrolls internally if needed, the status strip never scrolls away |
| Phone landscape | world left, compact panel right; status as one line over the world | height is the constraint: one-line previews, no tall modals |

Every layout: modals fit in the viewport with their primary button visible; no horizontal page
overflow; nothing critical hidden behind scroll. Text ≥ 18 px at 1080p desktop; on phones body
text ≥ 16 CSS px. The cited platform defaults to 17 pt for body text and sets an 11 pt minimum.

web accessibility criterion 1.4.10 Reflow names games among content that may need two-dimensional layout, so a
game may letterbox the world — but its UI text and controls still must not need horizontal
scrolling at 320 CSS px width.

## 10. Touch and pointer targets

- **≥ 44×44 CSS px** for every action target (web accessibility criterion 2.5.5 Target Size (Enhanced), AAA. The cited platform’s
  default control size is 44×44 pt). Hard floor 24×24 CSS px with spacing (web accessibility criterion 2.5.8, AA).
- **Spacing ≥ 8 px** between adjacent targets (Android accessibility guidance: 48 dp targets separated by
  8 dp; the cited platform suggests ~12 pt padding around bezelled controls, ~24 pt around bezel-less ones).
- The visible graphic may be smaller than the hit area; the hit area is what is measured.
- **No hover-only information**, no hold-only or drag-only actions (web accessibility criterion 2.5.7; game guidance intermediate
  "Avoid / provide alternatives to requiring buttons to be held down").
- Canvas hotspots are real elements (`[data-ga-action]`) sized to the same rules.
- Keep targets still while the player aims (game guidance intermediate: make accuracy-requiring elements
  stationary); do not animate the position of buttons in play.
