# Game-Anything UX DOM contract

Place these attributes on the rendered game DOM alongside the [Game API](game-api.md).
Use the same state paths and action IDs in every layout. The attributes describe the
screen a player can see before making a choice.

| Attribute | Placement and meaning |
| --- | --- |
| `data-ga-action="<id>"` | Pointer target for an action. The ID matches an item in `legalActions()`. |
| `data-ga-preview` | Consequence text inside an action or in an element referenced by its `aria-describedby`. Show it without hover. Include a number or a qualitative band such as Low, Medium, High, 低, 中, or 高. |
| `data-ga-delta="<meterKey>" data-ga-value="-15"` | A numeric claim inside a preview. The key matches `data-ga-meter`. Use a signed number or an inclusive interval such as `-20..-10`. The rendered text includes the same number or both bounds. A qualitative band can explain the choice, but substantial changes to a tagged numeric meter also require a numeric claim. |
| `data-ga-limit="1/1"` | On the action or a child. Uses remaining / maximum in the current turn, using nonnegative integers and a positive maximum. Show the ratio or equivalent player-facing text such as “1 left today” before use. |
| `data-ga-turn="<stateKey>"` | On `<html>`. Dot path to the current turn identifier in `state()`, a finite number or a nonempty string that changes when the turn advances. Games with intra-turn limits also expose `phase()`. |
| `data-ga-meter="<stateKey>"` | Meter element. A dot path to a finite number in `state()`, for example `resources.confidence`. The path still resolves after an action hides or replaces the meter. |
| `data-ga-min`, `data-ga-max` | Finite numeric endpoints of the meter's scale, with min < max. Supply both for delta checking. |
| `data-ga-threshold`, `data-ga-fail="below\|above"` | In-range numeric threshold and the direction that loses the game. `below` includes equality at the low end and `above` includes equality at the high end. Only use these on meters that can end the episode. |
| `data-ga-level="ok\|caution\|danger"` | Current warning state on a losing meter. Show a visible text or icon cue when warning. A colour change or the numeric value changing alone does not count. |
| `data-ga-warning` | Optional child of a meter containing the visible warning text or icon. When absent, the check compares the meter's nonnumeric text and icons with an observed `ok` state. |
| `data-ga-meter-label` | Optional child containing the meter's visible name. Use it when the meter's rendered text includes other copy such as units or warnings. |
| `data-ga-cause` | Visible line on the loss screen naming a meter that crossed onto its losing side, using its player-facing label. |
| `data-ga-risk="heavy\|fatal"` | On the action. Routine actions omit it. A visible caution cue can satisfy U9 for a fatal action when its actual click opens a confirmation before committing. |
| `data-ga-ui="<name>"` | Non-rule control. Use `confirm` for the control that commits a confirmed action. |
| `data-ga-hud="critical\|status\|reference"` | HUD role. Mark goals or other always-visible readouts that deserve critical layout checks as `critical`. All tagged meters get layout checks. |
| `data-ga-world` | World region or canvas. Mark a readable canvas directly, or put it inside the marked region, for latency sampling. |
| `data-ga-feedback` | Visible view that changes when input is acknowledged, such as a status line. Useful for animated or unreadable canvases, or when feedback lives outside actions, meters and the HUD. |

```html
<html lang="en" data-ga-turn="day">
  <body>
    <p data-ga-hud="critical">Keep the bank open.</p>
    <div data-ga-meter="resources.confidence" data-ga-min="0" data-ga-max="100"
         data-ga-threshold="0" data-ga-fail="below" data-ga-level="danger">
      <span data-ga-meter-label>Confidence</span>
      <span>15 / 100</span>
      <strong data-ga-warning>Confidence is about to run out</strong>
    </div>
    <button data-ga-action="sell-bond" data-ga-limit="1/1">
      Sell bond
      <span data-ga-preview>
        <span data-ga-delta="resources.confidence" data-ga-value="-15">−15 confidence</span>
      </span>
      <span>1 left today</span>
    </button>
    <canvas data-ga-world></canvas>
    <p data-ga-feedback role="status"></p>
    <!-- On loss, show: <p data-ga-cause>Confidence ran out.</p> -->
  </body>
</html>
```

## What the runner measures

- U8 checks horizontal document overflow and probes the bounds and hit testing of visible actions,
  meters, and critical HUD at 1920×1080, 1280×720, and 390×844. U7 checks visible action rectangles
  at 390×844 and 844×390 for a width and height of at least 44 CSS px and a gap of at least 8 px.
- U3 and U4 use visible, enabled, non-idle actions from sampled decisions. U4 forks each action
  from a snapshot, measures declared meter values via `state()`, then restores the snapshot. A
  change of at least max(0.5, 2% of scale) needs a visible claim. A point claim must be within
  max(0.5, 5% of the observed change). An interval must contain the observed change. The check also
  compares claims on meters that did not move substantially.
- U6 checks a used non-idle action when its last legal family member disappears while the phase
  and declared turn remain unchanged. Family is the action's `type` or its ID without a trailing
  number suffix such as `-12`. The disclosure must be visible before use. Plain visible text such
  as “once per turn” also counts if there is no structured limit on the action.
- U9 and U20 replay losing episodes at normal render speed. U9 checks the final pre-loss decision
  for visible warnings on every meter that crosses its threshold. U20 checks that the loss names
  at least one crossed meter. A meter's name comes from its label child when present, or from its
  rendered text with numbers and marked warning copy removed.
- U18 measures actual pointer input at 1920×1080 without `fast=1`. It observes a visible response
  in tagged UI or a readable, stable world canvas. An animated canvas can expose a DOM
  acknowledgement with `data-ga-feedback`. The budget is p95 ≤ 100 ms.

Legacy games can omit these attributes. A check reports **NOT_RUN** when its required declarations
or measurable samples are absent, with the missing evidence identified. When enough of the
contract is present to measure a defect, the check reports **FAIL**. A passing result describes
the sampled states and actions.

### Timed compound loss

For a deadline with a minimum target, put `data-ga-deadline` (the numeric clock path in
`state()`), `data-ga-due` (the deadline value) and `data-ga-target` (the minimum required
result) on the meter for the actual result. For example, a meter with `data-ga-meter="homes"`,
`data-ga-deadline="month"`, `data-ga-due="12"` and `data-ga-target="40"` describes a charter
that expires at month 12 with fewer than 40 homes.

Before the decisive action, display the deadline, actual and target values and a readable
warning cue on the meter. Use the existing danger or caution-with-confirmation behavior. Mark
the terminal reason with `data-ga-cause="homes"` and include the visible player-facing meter
name in that message. The gate samples the clock crossing the deadline and the target being
unmet at the deadline. Numeric collapse meters still use the threshold attributes.
