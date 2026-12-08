# Turn-based policy management

Set one instrument and send one crew signal per shift. The signal changes expectations immediately.
The order reaches the site in stages, so a forceful correction can arrive after the worst of the problem
has passed. Finish with the reading in band, strain under its limit, and enough crew trust to sign off.

| Theme | Domain | Style |
| --- | --- | --- |
| `default` · Orchard Airworks / 果园风房 | Inland orchard ventilation, with roof heat, tray deliveries and cold fronts | Flat Vector |
| `kiln` · Kiln Relay / 窑火接力 | Ceramic firing, with a split-response cooling jacket | Ink & Paper |
| `observatory` · Observatory Hush / 观星台静音班 | Observatory acoustics, with delayed baffles and echoes | Cozy Pixel |

## Play and build

```sh
node harness/cli/ga.mjs serve harness/kits/genre-templates/policy-turns
node harness/kits/genre-templates/policy-turns/materialize.mjs kiln .ga-tmp/kiln-relay
node harness/cli/ga.mjs serve .ga-tmp/kiln-relay
node harness/cli/ga.mjs arena .ga-tmp/kiln-relay --n 8 --policies informed,random
```

Use the five order positions, then send a crew signal or stay silent. Some opening shifts allow
only small adjustments. The illuminated duct marks show which earlier orders reach the site
this shift. The outlook assumes no new incidents and keeps the current instrument setting.
The language button preserves the shift. Append `?lang=en`, `?lang=zh-CN` or `?seed=17` to the play URL.
Escape pauses or resumes. Replay restarts the same seed.

## Author a theme

Copy `theme.json` to `themes/<slug>/theme.json` and `rules/default.json` to `rules/<slug>.json`.
Materialize the pair to a new directory. The browser and the headless environment both use the rules
generated from that pair.

| File | Knobs |
| --- | --- |
| `theme.json` | Package ID, world name, 2D style pack, and complete English and Chinese titles, goal, instrument names, tutorial lines and incident bulletins. Every incident ID and tail needs a localized bulletin. |
| `theme.json` `art` | The `orchard`, `kiln` and `observatory` scene slots pair with `rotor`, `wheel` or `baffle`, `flag`, `bell` or `lamp`, and `flat`, `hatch` or `pixel` drawing. |
| `rules/<slug>.json` | Domain slug, instrument range, opening limits and neutral setting. Weighted lag stages sum to 1 and set the outlook horizon. Tune activity, reading, pulse and expectation responses, guidance and trust, and crisis thresholds. |
| `rules/<slug>.json` `tiers` and `incidents` | Four tiers control shift count, starting pressure, incident intensity and the three handover limits. Incident entries choose a signed load or pulse, arrival fraction, jitter, spread, optional decaying tail and optional difficulty filter. |

The nine action IDs are stable. Each order can be inspected in the public observation and the
agent contract is in [env-card.md](env-card.md). [Domain rules](design/domain.md) gives the fictional model
and the verifier's exact boundaries.

```sh
node harness/kits/genre-templates/policy-turns/materialize.mjs --sync-default
node harness/kits/genre-templates/policy-turns/materialize.mjs --check
node --test harness/kits/genre-templates/policy-turns/template.test.mjs
node .ga-tmp/kiln-relay/build-rules.mjs --check
```

The source family compiles a playable default. A materialized copy retains inputs in `game/data/`
and can rebuild `game/rules.js` locally after a coefficient edit. Generate a new copy after changing
the observation declaration inputs, phase IDs or localized incident names.
