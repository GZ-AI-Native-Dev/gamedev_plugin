# Courtroom reaction

Listen to an incoming call, compare it with the signed sheet, and clear it or interrupt on the ground that conflicts. A quick correct call stops the machinery. A false hold uses one of the desk's warnings. Catch the closing reference error to keep the full packet in the archive.

| Theme | Shifts | Operating rule | Style pack |
| --- | --- | --- | --- |
| `default` · **Hold the Run / 暂停出印** | Market edition, festival edition | Counts lie within the edition's signed tolerance. | Ink & Paper |
| `funicular` · **Last Car Down / 末班下山** | Ridge service, summit service | Passenger counts stay at or below the signed cap. | Bold Comic |
| `seed-bank` · **Cold Intake / 冷库验收** | Upland lots, valley lots | Packet counts meet the signed minimum. | Monochrome Dither |

```sh
node harness/cli/ga.mjs serve harness/kits/genre-templates/courtroom-reaction
node harness/kits/genre-templates/courtroom-reaction/materialize.mjs funicular .ga-tmp/last-car-down
node harness/cli/ga.mjs serve .ga-tmp/last-car-down
node harness/cli/ga.mjs arena .ga-tmp/last-car-down --n 8
```

Click **Pick up the line** and **Hear the rest**, then let a clean call through or pick the conflicting field. The first call teaches both actions. On a keyboard, Enter hears or clears, keys 1–7 select the grounds in order, Space picks up or waits, A holds the line in Live Wire, and Escape pauses. Use Pause to choose a shift or decision pace. The language button keeps the same packet, clock and score. Add `?lang=en` or `?lang=zh-CN` to select the opening language, `?seed=17` to replay a shift, and `?fast=1` to use only explicit simulation steps.

## Author a theme

Copy the root `theme.json` to `themes/<slug>/theme.json` and `rules/default.json` to `rules/<slug>.json`.

- The theme controls world and character roles, the canonical pack, the machine illustration slot (`press`, `rail`, or `vault`), the seven control symbols and bilingual copy. Give each field a short label and translate every symbolic value whose meaning changes between locales.
- The rules table defines seven fields in action order, their value pools, and the adjudication operator for each. `exact` compares names or codes. `within` uses an inclusive tolerance. `minimum` and `maximum` use inclusive bounds. Numeric fields use an authored list of compliant offsets and a separate `deviation` for altered calls. Raising a tolerance can make the same heard value compliant.
- Each scenario sets the threshold for clearing or holding the shift, a practice lead above the clearance line, optional numeric overrides, and three acts. An act grants specific grounds and carries a list of packets. A packet lists its compared fields in audible order. `alter` selects a generated changed field. The comparator decides the ruling. `good` adds a favorable clearance bonus.
- Preserve the clean first packet and the second packet's first-ground contradiction. The two marked practice rows and the focused grounds teach a four-packet shift. Unmarked middle rows shuffle by seed. Preserve the fixed archive call and its following review at the end of the closing act.

Run the materializer with the theme slug and a new destination. The resulting package contains the shared kernel, shell styling, tutorial, agent policy, local assets and embedded rule data. Adjust a materialized package's `game/data/rules.json` and run its own `build-rules.mjs` to rebuild the VM-compatible rules. Keep action IDs, rule IDs and seed ranges stable.

```sh
package=$(node harness/kits/genre-templates/courtroom-reaction/materialize.mjs --sync-default)
node harness/kits/genre-templates/courtroom-reaction/materialize.mjs --check
node "$package/build-rules.mjs" --check
node --test harness/kits/genre-templates/courtroom-reaction/template.test.mjs
```

Environment and rewards (`env-card.md` in the built package)
