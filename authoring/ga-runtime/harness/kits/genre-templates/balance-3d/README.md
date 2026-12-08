# Torque balancing (3D lever balance)

A 3D balancing template: loads sit on one arm of a beam, and the player sets a counterweight at one of three sockets on the other arm. The beam stays level only when the mass–distance moments match within the tolerance. The rule kernel, actions and reward are the same for every theme; a theme changes only data, copy and art.

| Theme | Domain | Look |
| --- | --- | --- |
| `default` — **Balance the Load** (sample) | Freight yard counterweights | Low-poly Diorama, sunny yard with warehouse, containers and crane |
| `theater` — **Set Balance** | Stage counterweights for scenery flats | Toon 3D, theatre stage with curtains, spotlights and front-row seats |

In the sample theme, **Balance the Load** puts a loading crew around a beam that tips when one side pulls harder. A lighter weight far from the pivot can hold a heavier load close to it. The first two loads highlight the sockets in order. The rest of the shift asks the player to judge the masses and arms of one or two crates before choosing a socket.

```sh
node harness/cli/ga.mjs init .ga-tmp/load-yard --id load-yard --title "Balance the Load" --template balance-3d
node harness/cli/ga.mjs serve .ga-tmp/load-yard
node harness/cli/ga.mjs init .ga-tmp/set-balance --id set-balance --title "Set Balance" --template balance-3d --theme theater
node harness/cli/ga.mjs env .ga-tmp/load-yard
node harness/cli/ga.mjs arena .ga-tmp/load-yard --split heldout --n 64 --policies informed,random
```

Use the three socket buttons or keys 1–3. Space skips a load. Escape toggles pause. Select a language in the top bar or append `?lang=en` or `?lang=zh-CN`. Append `?seed=17` to replay the same shift.

## Make a variant

Copy `theme.json` to `themes/<id>/theme.json` and `rules/default.json` to `rules/<id>.json`. Run `ga init --template balance-3d --theme <id>` with a fresh path and title. The theme selects a 3D pack, prop colors, the yard or stage dressing, the two locale tables and the first-look answer key. Set Balance supplies a working example with different masses, thresholds, scene dressing and the Toon 3D tokens. The same scene module reads both.

The rules file has three ordered socket distances and three difficulty tiers. The two fixed opening loads must balance at the first and second sockets. Later loads are seeded. One good job requires the absolute difference between the opposing mass–distance sums to fit the current tolerance. Multiplication by local gravity cancels from the comparison. The verifier scores successfully balanced jobs and checks the tier quota.

Each theme ships a crew sheet in `art/<theme id>/cast.webp` (three people × idle, cheer, wince, brace on a 4×3 grid, prompts in `provenance.json`); the crew stand as billboards around the beam and react to each placement. A spirit level on the beam, a damped swing, confetti or dust, and a camera nudge mark each landing. The package includes a local copy of 3D renderer and needs a WebGL 2 browser. [Visual and rule references](references.md).
