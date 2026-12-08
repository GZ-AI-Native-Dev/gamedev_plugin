# Cross-country soaring race

Fly an unpowered wing through wind and sinking air. A detour into a lift column
gives you height for the next leg, but spends race time. A steeper turn eats
more height and raises the airspeed you need to stay flying. Read the direct
glide margin before committing to the finish.

| Theme | Domain | Style |
| --- | --- | --- |
| `default` · Kilnwind Cup / 窑风杯 | Timed kiln-vent plumes in a clay basin | Kiln chart, a 3D project style with a printed terrain palette |
| `glasshouse` · Glasshouse Relay / 暖棚接力 | Broad, short heat pulses across greenhouses and orchards | Low-poly Diorama |
| `snowmelt` · Snowmelt Sprint / 融雪冲线 | Alpine convection at the snowline, with sink at the plume edge | Toon 3D |

```sh
node harness/cli/ga.mjs serve harness/kits/genre-templates/soaring-race
node harness/kits/genre-templates/soaring-race/materialize.mjs glasshouse .ga-tmp/glasshouse-relay
node harness/cli/ga.mjs serve .ga-tmp/glasshouse-relay
node harness/cli/ga.mjs arena .ga-tmp/glasshouse-relay --split heldout --n 8
```

Click **Speed up** to take control. Up/down change target airspeed, left/right
change bank, and Space holds the current controls. The same five actions are
available on touch. Escape pauses. The pause menu chooses a course tier and
starts a new flight. The language switch keeps the current flight. The URL takes
`?lang=en`, `?lang=zh-CN`, `?seed=17`, and `?day=0` through `?day=3`.
With `?fast=1`, only explicit commands advance flight time. Browser play needs
WebGL 2.

## Make a variant

Copy `theme.json` to `themes/<slug>/theme.json` and `rules/default.json` to
`rules/<slug>.json`. Change the package ID and give the two files the same
`domain`. Materialize the slug to a new directory.

| Input | What it changes |
| --- | --- |
| `theme.json` | Package title, finish landmark, scene identity, en and zh-CN instrument and tutorial strings, first-look answer key |
| `pack` / `projectStyle` | Canonical 3D style and local pins, or the ten semantic colors for a project style |
| `art` | Landmark family (`kiln`, `glasshouse`, `snow`), material style (`contour`, `faceted`, `cel`), wing silhouette (`forked`, `straight`, `swept`), camera offset, dressing seed |
| `rules/<slug>.json` → `airframe` | Polar, reference and stall speed, speed increments and bounds, four bank angles, acceleration, recovery loss and climb credit |
| `course` | Launch point, initial source range, ground waves, ridge placement, gate elevation, aprons and glide reserve |
| `lift` | Column lifetime, onset, visibility, decay, recurrence, sink annulus, centring and course bands |
| `days` | Four route lengths, wind and sink, lift strength/radius/spacing, unmarked sources, lift ceiling, allotted ticks and rival behavior |

Each copy carries the shared kernel, shell styles, tutorial, local rule
inputs, a read-only compiler check, and its observation-only policy.
Route choice means leaving the direct track to spend time circling a lift
column and choosing when to resume the glide. The [rulebook](design/domain.md)
specifies the fictional model and scoring. The environment card (`env-card.md` in the built package)
documents the observation, verifier and three seed ranges.

The bundled three.js r187 modules were minified from the repository's
`harness/kits/engine-templates/3d/game/assets/three` source with esbuild 0.28.2 using
`--minify --format=esm --legal-comments=eof`. The three.js MIT licence and the
Earcut ISC notice ship in `game/THIRD-PARTY-NOTICES.md`. Both pack variants pin their
local style files with the template's shared style installer.

## Author checks

```sh
package=$(node harness/kits/genre-templates/soaring-race/materialize.mjs --sync-default)
node harness/kits/genre-templates/soaring-race/materialize.mjs --check
node "$package/build-rules.mjs" --check
node --test harness/kits/genre-templates/soaring-race/template.test.mjs
node harness/cli/ga.mjs verify .ga-tmp/glasshouse-relay
```

Edit the authored files above and `game/scene.js`, `game/scene.css` or
`game/shell.js`. The sync command regenerates the default playable files,
and the materializer takes the latest sources for each new copy.
