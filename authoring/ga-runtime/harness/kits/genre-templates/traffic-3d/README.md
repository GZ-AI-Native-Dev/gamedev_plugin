# Traffic management, 3D signal timing

Set a common cycle and decide how much green each phase gets. Stagger later gates so a released group arrives during green. A shorter cycle spends more of the shift switching between the two phases. Watch the convoy sweep across the gates when the offsets line up.

| Theme | Domain | Look |
| --- | --- | --- |
| `default` · **Kiln Shift / 窑场交班** | Clay transfer sleds, kiln staging lines and firing handover | Terracotta and enamel project style |
| `glasshouse` · **Under Glass / 温室集货** | Nursery tray tugs, short loading bays and a late pickup | Low-poly Diorama |
| `parade` · **Lantern Marshal / 灯游巡场** | Lantern wagons, drum crews and a procession finale | Toon 3D |

## Play a copy

The family builds on demand. From a source checkout, choose a theme and a fresh output package.

```sh
node harness/kits/genre-templates/traffic-3d/materialize.mjs default .ga-tmp/kiln-shift
node harness/cli/ga.mjs serve .ga-tmp/kiln-shift
node harness/kits/genre-templates/traffic-3d/materialize.mjs glasshouse .ga-tmp/under-glass
node harness/kits/genre-templates/traffic-3d/materialize.mjs parade .ga-tmp/lantern-marshal
```

Use the green-share buttons on each gate, the angle buttons to move downstream offsets and the cycle control in the console. **Run window** or Space applies the plan. Escape pauses. The top bar switches languages during play and toggles sound. Use `?seed=17&lang=zh-CN` for a repeatable opening. Use `?fast=1` for synchronous replay and captured tests. Play requires a WebGL 2 browser.

## Make a variant

Copy `theme.json` to `themes/<slug>/theme.json` and `rules/default.json` to `rules/<slug>.json`. Build the new slug into a fresh directory. Every generated package includes its compile inputs, Game API manifest, requirements, authored rule map, shared kernel, scene, shell, tutorial, informed policy and environment card.

| Authoring field | What it changes |
| --- | --- |
| Theme `id`, `world`, `domain`, `setting`, `era` | Game identity, world description, named rule system and catalogue tags |
| Theme `locales` | Bilingual titles, instruction copy, route names, three gate names, three phase names and endings. Use `{limit}` in the goal. Common control and feedback strings are in `game/copy.json`. |
| Theme `pack`, `palette` | Canonical 3D pack, or null for the project palette |
| Theme `art` | Landmark `kilns`, `glasshouses` or `pavilions`; vehicle `sled`, `tug` or `float`; finish `enamel`, `matte` or `cel`; scene material, route, sign and light colours |
| Rules `mainDemand`, `junctions[].crossDemand`, `throughShare`, `reverseRatio`, `crossReverseRatio` | Demand curve and direction mix. List one value per window in each demand array. |
| Rules `junctions[].opens`, `blocks`, `link`, `progressionSpeed` | Gate opening order, staging length per direction, distance to the prior gate and travel speed. Closed gates become available in their authored window. |
| Rules `lanes`, `saturation`, `metresPerUnit`, `lostPerPhase`, `progressionMark` | Service and storage geometry, switching time, and arrival fraction that triggers the green wave cue |
| Rules `cycle`, `split`, `offsetStep`, `edits`, `periodSeconds`, `periods`, `delayLimit`, `tiers`, `defaultDifficulty` | Timing ranges, decision budget, shift length, win limit and four points on the demand curve |

Direction order is through forward, through reverse, feeder forward, feeder reverse. Keep three ordered gates. The first opens at window zero. The two later gates open at distinct window indices, with positive link distances. Keep the starting cycle and split inside their ranges with room for editing in either direction. Scale on the browser tier is 1. The compiled JSON is in `game/data/rules.json`. Re-materialize after changing dimensions of the game API observation space or the timed opening.

The fictional rules are versioned in `design/knowledge.json` and the paired table. Delay settles in aggregate. Queue bands show each approach's last peak as a fraction of storage. Small groups of vehicles visualize the plan at readable spacing. Cycle, splits, offsets and shortage settle in the browser and the headless env through the same rules.

## Rebuild and verify

```sh
node .ga-tmp/kiln-shift/build-rules.mjs --check
node --test harness/kits/genre-templates/traffic-3d/template.test.mjs
node harness/cli/ga.mjs arena .ga-tmp/kiln-shift --n 8 --split heldout --policies informed,random
node harness/cli/ga.mjs env .ga-tmp/kiln-shift
node harness/cli/ga.mjs verify .ga-tmp/kiln-shift
```

The policy uses the visible forecast and last counts to estimate the common cycle, critical split and progression delay. The included browser evidence runner uses normal click inputs from this policy, checks locale switching, pause and restart, and writes the opening, mid-play and result as local QA evidence.

```sh
node harness/kits/genre-templates/traffic-3d/evidence.mjs .ga-tmp/traffic-evidence .ga-tmp/kiln-shift
```
