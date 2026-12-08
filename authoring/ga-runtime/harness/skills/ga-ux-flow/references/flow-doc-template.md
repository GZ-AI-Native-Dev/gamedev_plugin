# `design/flow.md` template

Copy the skeleton, fill every section, delete nothing (write "none" with a reason). Keep it
specific: ids, numbers, pixel regions, seconds. The builder builds from it; the checks in
`automated-checks.md` and the reviewer read it.

```markdown
# Flow: <game title>

## 1. Screens and states
<Mermaid stateDiagram-v2 of every screen and play sub-state>

| From | Trigger | To | Player sees | Max wait |
|------|---------|----|-------------|----------|

## 2. Core path
Core loop in one line: <observe → decide → act → world answers → read result>.

| Action (id prefix) | Trigger (click / key) | Clicks | Keys | Pointer travel px @1080p | Options in view | Words before acting | Ack ≤ 100 ms by |
|---|---|---|---|---|---|---|---|

Max options in view at any decision: <n ≤ 7>. Actions at t0: <list, ≤ 4>.

## 3. Information flow
| Moment | Must know | Shown where | Form (world / number / words) | Appears | Disappears |
|---|---|---|---|---|---|

Telegraphs (threat → first visible sign → decisions of warning):
| Threat | First sign | Decisions before it can hurt |
|---|---|---|

## 4. First minute script
| t (s) | On screen | Player does | World answers (≤ 100 ms) | Player learns | If idle 5 / 10 / 20 s |
|---|---|---|---|---|---|
Target time to first purposeful action: <s ≤ 30>. Words on the t0 screen: <n ≤ 40>.

## 5. First five minutes
| Beat id (levels.json) | Minute | New concepts (≤ 2) | First safe encounter | First real test | Goal line shown |
|---|---|---|---|---|---|

## 6. HUD spec
| Element | Tier (1/2/3) | Data (state key) | Format | Threshold / warning rule | Diegetic twin | Position: 16:9 / 4:3 / phone P / phone L |
|---|---|---|---|---|---|---|

## 7. Action catalogue
| Id prefix | Label | Preview line (exact text pattern) | Class (routine/heavy/fatal) | Confirm or undo | Limit and how shown | Key | Disabled reason text |
|---|---|---|---|---|---|---|---|

## 8. Feel spec
| Event | Rank | Visual (anticipation / impact / settle) | Sound | Shake px | Hit-stop ms | Duration | Reduced-motion variant |
|---|---|---|---|---|---|---|---|

## 9. Layouts
For each of 21:9, 16:9, 4:3, phone portrait, phone landscape: grid areas, world share,
panel width, where tier 1 sits, what scrolls (only inside panels), safe-area handling.

## 10. Accessibility
Settings offered, defaults, keyboard map, colour pairs used for states and their non-colour
cue, web and game accessibility requirements not met and why.

## 11. DOM contract
Every `data-ga-*` attribute this game sets (automated-checks.md §1), by element.

## 12. Assumptions and open questions
```

## Worked excerpt (illustration, based on the archived bank-run prototype)

This shows the level of detail expected. Rule numbers are taken from the bank-run round-2
review and playtest; layout values are illustrative, not measured.

### 4. First minute script (excerpt)

| t (s) | On screen | Player does | World answers | Player learns | If idle 5 / 10 / 20 s |
|---|---|---|---|---|---|
| 0 | lobby at night-blue dusk, one depositor walking to the counter (only moving thing); goal line "撑过 12 天，资本到 50"; meters 金库 / 存款 / 资本 / 信心; one button `收下存款 · 金库 +10` | — | — | where the counter and vault are | pulse the button / prompt "收下这笔存款" next to it / hand pointer |
| ~5 | same | clicks `收下存款` | coins arc into the vault, `金库 +10` chip, vault shelf fills, soft coin sound | deposits fill the vault | — |
| ~8 | borrower walks in; card with 3 clue chips; `批准贷款 · 金库 −10 · 每晚 +1.1` and `婉拒` | reads chips | — | loans take cash out of the vault | prompt anchored to the card after 10 s |
| ~15 | — | approves | coins leave the vault, a loan card pins to the board | the vault can empty | — |
| ~20 | reserve line appears on the vault meter with its number, once, with a 1-line note | — | line pulses once (static under reduced motion) | there is a line to keep | — |

### 7. Action catalogue (excerpt)

| Id prefix | Label | Preview line | Class | Confirm / undo | Limit | Key |
|---|---|---|---|---|---|---|
| `serve` | 付款 | `金库 −{amt} · 信心 +{c}` | routine | — | — | Space |
| `borrow-cb` | 向中央银行借 {amt} | `金库 +{amt} · 每晚利息 6 % · 信心 −12（柜台缺钱已被看见）` | heavy | undo this turn | cap shown: `最多还能借 {cap}` | B |
| `sell-bond` | 折价卖出债券 | `金库 +{0.8×v} · 资本 −{0.2×v}` | heavy | undo this turn | — | — |
| `close-doors` | 关门谢客 | `⚠ 信心 −30 · 门外人群变大` | fatal when 信心 ≤ 30, else heavy | confirm in place, 3 s | — | — |
| `end-day` | 打烊 | `还有 {n} 人没办完 · 信心 −{k}` when n > 0 | heavy when n > 0 | confirm in place | — | Enter |
| `rate-up` | 提高利率 | `每晚 {r}%（约 {cost}）` | routine | — | `今天还可 1 次` | ↑ |

(The `borrow-cb` row shows a design problem the review found: the K4:follow action costs the
same confidence as a fire sale. A flow.md that has to write the preview line exposes it.)

### 6. HUD spec (excerpt)

| Element | Tier | Data | Format | Warning rule | Diegetic twin | Phone portrait |
|---|---|---|---|---|---|---|
| 信心 | 2 → 1 in warning | `confidence` | `信心 33 / 100 ▼9`, bar with mark at the panic level | caution ≤ 40, danger ≤ 25 or when the next unserved customer would cross it | window crowd size, faces | top status row, never scrolls |
| 金库 | 2 → 1 in warning | `vault` | `金库 31 · 储备线 25`, shelf fill | caution < 1.5× line, danger < line | shelves emptying | top status row |
