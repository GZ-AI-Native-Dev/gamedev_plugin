# Forecast duel

Read the instruments, file a trend, then call tomorrow's outcome. A wrong class can halve the
commission's trust. In a ranked season the last commission scores double, so a good lead can still vanish. The rival
always calls a repeat of today, and both players earn a mark for an exact outcome.

| Preset | Setting and domain | Style |
| --- | --- | --- |
| `default` | **Kiln Watch / 守窑人**, a pottery yard's firing circuit | Ink & Paper |
| `tram-yard` | **Switchyard Signal / 岔道风向**, a depot's dispatch queue | Flat Vector |
| `print-room` | **Night Press / 深夜压印**, a night shift at the letterpress | Monochrome Dither |

The presets use original fictional specifications. Read the signal glyphs against the forecast
buttons. A trend trace can point up, down or stay level. A missing report is marked at its source.
The desk remembers the last settlement while you read the next signals.

## Play

From the repository root, serve the default or build an independent variant.

```sh
node harness/cli/ga.mjs serve harness/kits/genre-templates/forecast-duel
node harness/kits/genre-templates/forecast-duel/materialize.mjs tram-yard .ga-tmp/my-switchyard
node harness/cli/ga.mjs serve .ga-tmp/my-switchyard
```

Use `?lang=en` or `?lang=zh-CN` for the starting language. The language button keeps the active run.
Use `?seed=17` for a repeatable episode or `?fast=1` for a scripted replay. The game also respects
reduced motion.

## Make a theme

Add `themes/<slug>/theme.json` and `rules/<slug>.json`. The compiled rules and the browser read the
same data. The shell, scene renderer, kernel and tutorial are reused by all presets.

| Change | File and meaning |
| --- | --- |
| Setting and language | `theme.json` sets the package ID, world and both locale tables. Set five outcome names in action-slot order and three rows of five observation labels in device-code order. Supply a measure name, a rival and four commissions. |
| Appearance | `pack` selects a pinned 2D or 2.5D pack. `art.scene` selects `kiln`, `tram-yard` or `print-room` from the original drawings. Set five distinct `art.symbols` in outcome order. |
| Outcome sequence | `transitions` is the 5×5 next-outcome weight table indexed by today's outcome. `loads` sets the readings and `trend.jitter` sets their bounded variation. |
| Public instruments | Each entry in `channels` maps an outcome to its public device code and declares its confusion weights. `trend.threshold` defines the inclusive up and down boundaries. `trend.step` defines their displayed trace slope. |
| Stakes and scoring | `tiers` sets the day count, start and target trust, reliability and report availability, double stakes and practice mode. Outcome rows in `outcomeScore` are forecasts, columns are actuals. `classes` sets which misses halve trust. Trend-score order is falling, steady, rising. |
| Opening | `opening` supplies today plus two calibration outcomes. Make the first load increase clear enough to meet the trend threshold. The opening prompt uses the actual first outcome and locale. |

Keep the eight wire actions and observation field names stable. Change a deciding rule and replay
the same seed and actions before accepting a new theme. The package's environment card (`env-card.md` in the built package)
documents the headless interface and baseline comparisons.

```sh
node harness/kits/genre-templates/forecast-duel/materialize.mjs --sync-default
node harness/kits/genre-templates/forecast-duel/materialize.mjs --check
node --test harness/kits/genre-templates/forecast-duel/template.test.mjs
node .ga-tmp/my-switchyard/build-rules.mjs --check
node harness/cli/ga.mjs arena .ga-tmp/my-switchyard --split heldout --n 8 --policies informed,random
```

A materialized package carries its own
compiler and compile inputs under `game/data/`. Build the theme again after updating its source
pair so its manifest, tutorial, locale and rules stay in agreement.
