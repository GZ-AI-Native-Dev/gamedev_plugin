# Content as data

Write the rules once and use them to play each new JSON row. Start with one normal case, one cheap mistake and a visible result. Add a second case by changing only JSON and locale strings, then play it before authoring a batch.

## Files and IDs

| File | What belongs there | What reads it |
|---|---|---|
| `design/levels.json` | Planned beat IDs, rule IDs, new ideas, expected difficulty and the time or turn-pressure plan | Existing difficulty and onboarding diagnostics. A running game reports the current beat with `window.__GA__.phase()`. |
| `game/data/levels.json` | Playable map routes when points and directed links fit the game | The game's rules and renderer. The editor and `ga content check` recognize the catalog below. |
| `game/data/cases.json` | Authored jobs, encounters or contracts. Each row has an ID, an initial situation, applicable rule and asset IDs, goal parameters and a locale key. | A package-local validator and the rules' seeded selector. |
| `game/data/cards.json` | Card rows with stable ID, name and description keys, cost, effect ID and parameters, and reward-pool membership | A package-local validator, rules that dispatch to supported effects, and the hand renderer. |
| `game/i18n/{en,zh-CN}.json` | Display names, goals, choices, outcomes, and accessibility labels keyed by content ID | Browser UI and any tool that displays that copy. |

For cases and cards, use a versioned object with one array per table and relationships by ID. The engine-specific tables can already live in a single `rules.json`. Keep that layout if it admits new rows without switch statements. New mechanics need executable rules and a new effect or constraint type, while new instances of a supported mechanic should need data only. Use the existing pack format when a supported genre already has one.

Keep IDs stable across languages, array reordering and visual revisions. Keep all selection weights positive and finite, validate the range and unit of every numeric field, and reject duplicate IDs, unknown references and effects with missing parameters during the data build. An opening list and weighted pools can reference the same case IDs. Keep random selection seeded and use a deliberate ordering for pool draws. Preserve legacy IDs or write an explicit save and replay migration when replacing them.

The shipped browser and headless runner must use the same rule inputs. Use the package's `build-rules.mjs` to embed validated JSON in `game/rules.js` for the VM, as described by the [game API](../../../kits/schemas/game-api.md). Make `--check` compare expected and shipped bytes without writing. Keep train and held-out selections disjoint and hidden future rows out of observations. Test a known winning route and its tempting failure against the terminal verifier. A structurally valid route can still fail its actual time, budget, load, or sequencing constraints.

Here are two package-specific data rows. The workshop resolves `recipeId` and spends turns on actual station operations. The card game resolves `block` from its supported effects and adds two block when the card is played. A second ticket or card can use the same fields and handlers.

```json
{"version":1,"cases":[{"id":"tube-repair","titleKey":"case.tube-repair","ruleIds":["K1"],"recipeId":"patch-and-fit","goal":{"completedTickets":1,"deadlineTurns":4}}]}
```

```json
{"version":1,"cards":[{"id":"brace","nameKey":"card.brace.name","descriptionKey":"card.brace.description","cost":1,"effect":{"id":"block","amount":2},"rewardPools":["workbench"]}]}
```

## Playable route catalog

Use this format when the level has an authored route graph. It models a route at the scale of rooms, stations, landings or stages. World geometry and family-specific parameters can live in their own tables keyed by level or point ID.

```json
{
  "version": 1,
  "kind": "level-catalog",
  "levels": [
    {
      "id": "lookout-run",
      "kind": "teach",
      "titleKey": "lookoutTitle",
      "goalKey": "lookoutGoal",
      "intendedDifficulty": 1,
      "newConcepts": ["Follow a marked trail"],
      "optional": false,
      "start": "trailhead",
      "goal": "lookout",
      "nodes": [
        { "id": "trailhead", "x": 1, "y": 3 },
        { "id": "lookout", "x": 6, "y": 1 }
      ],
      "links": [{ "from": "trailhead", "to": "lookout" }]
    }
  ]
}
```

- Use lowercase slug IDs. Each point is on an 8 × 5 integer grid using zero-based coordinates. A square holds one point. Add two directed links where movement is legal both ways. Start and goal are distinct existing points, and the goal needs at least one directed path from the start.
- Array order is the campaign order. The first required level is `teach` and difficulty 1 or 2. Playable levels use the same type names as the beat plan. The first two required levels and any `teach` level introduce at most one idea. Later levels can introduce up to two. Leave `newConcepts` empty where the game reuses known ideas. Increase required difficulty by at most two bands per step and use easier steps for breathers. Optional rows sit outside this mainline comparison.
- The editor discovers the default file. If `ga.json.editor.contentPacks` is set, include the catalog in that list of package-relative JSON paths under `game/data/`. Existing production packs can be listed alongside it. The standalone check can also run on a single catalog with `node harness/cli/lib/content.mjs lint <file>`.
- `ga content check` checks the graph, the difficulty sequence and early idea count. Run the normal i18n check for displayed copy and the rules verifier or solver for actual play. Verify a deliberate dead end gives feedback or an affordable retry.

[Ridge Dispatch](../examples/ridge-dispatch/) reads its catalog on startup. Its preview and direct browser entry share `walk`, `destinations` and `reset`. Start at the trailhead, turn at the switchback and deliver the parcel to the lookout.

## Previewing an unsaved route

The editor opens the live browser entry with `?editor=1&lang=<locale>`. An editor-aware game can load the draft in memory through the existing version-1 `postMessage` channel.

| Direction | Message | What to do |
|---|---|---|
| Editor → game | `{type: "ga-editor:hello", version: 1}` | Accept messages only inside the editor preview and from the parent on the expected loopback origin. Remember that origin after the handshake. |
| Game → editor | `{type: "ga-editor:ready", version: 1, picks: [], drafts: ["level-catalog"]}` | Advertise draft support after the real gameplay renderer and rules can reset from the catalog. Keep `picks` if the game already supports tile or character placement. |
| Editor → game | `{type: "ga-editor:test", version: 1, request, path, catalog, level}` | `path` is the edited package-relative file. Check that this path is an accepted catalog input. Find the requested level ID in the validated catalog and start the normal gameplay loop with it in memory. |
| Game → editor | `{type: "ga-editor:test-ready", version: 1, request}` | Echo that request to the verified origin once the preview has reset and can take input. |

See [the trail preview](../examples/ridge-dispatch/game/trail.js) for the exchange. Existing games still open their saved build in the same preview. On those builds, save the changes, run the package's data build if needed and reload. The existing live-placement handshake uses `ga-editor:mode` and `ga-editor:pick` with either `point: {x,y}` for tiles or `point: {region}` for characters.

Give every route connector a durable DOM ID. Redraw the route behind it and use Tab to verify focus survives both a connection and its undo.

## Template integration

The three genre templates compile `game/data/rules.json` with `game/data/environment.source.txt` and `game/data/domain.source.txt`. Preserve that shared browser and headless build. Their generated `design/levels.json` phase IDs must still match `phase()`. Their current runtime uses fixed phase boundaries. Adding a row to the plan alone adds no playable encounter.

| Template | Current input | Where to add a JSON content seam |
|---|---|---|
| Room management | `recipes` are pairs of station indices. The opening takes the first three and future tickets draw from the pool. The rules finish a ticket after two steps. | Use stable case and recipe IDs, an explicit opening queue and weighted shift pools. Put order deadlines and station loads in a case row. Preserve the two-step contract or generalize completion to the actual recipe length in both runtimes. |
| Card roguelite | Four fixed action slots and a four-way counter table. The opening intent order is fixed in source and later encounters are generated. | Put intent sequences and reward pools in encounter rows and put card effects in card rows. Keep actions as hand slots and resolve a card ID from the current hand. Extend the observation view to describe available cards without leaking future draws. |
| Builder sandbox | The rules generate boards with fixed row indices and `length`. Two material types are applied by the existing placement actions. | Give contracts authored boards, start and finish IDs, budget and load constraints. Translate route graph points to the builder's live geometry before applying edits. Reuse the actual load and budget test and make any JSON-only variation pass it. |

For a family that adopts the route map, wire the draft handshake into the existing shell and reuse the level setup function in both normal and draft play. A package can use data-driven cases or cards without adding a route graph. Prove the seam by adding one row and one fixed-seed acceptance replay per adopted family.
