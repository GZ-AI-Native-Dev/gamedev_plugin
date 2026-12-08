# Persistent Ink scenes

Use the story runtime when what a player does in one scene changes what characters
remember, own or can do in another. Each legal choice is a game action. Ink follows
that action through its diverts to the next decision, emitting locale keys for the view.
The same embedded Ink program runs in the browser and in `ga env`.

## Author and build

Add `game/data/dialogue-runtime.json` beside `dialogue.ink`, `dialogue-casting.json`
and `rules.source.js`.

```json
{
  "start": "start",
  "items": { "ticket": "ticket_owner" },
  "memory": { "ben": ["tried_oven"] }
}
```

- `start` names the first Ink knot. Emit a standalone `scene.bench` token to enter
  the drawing for `bench`. A later token replaces the scene and clears preceding
  lines from the current presentation. Knots can change within a scene.
- Use ordinary Ink `VAR`, `~ name = value`, conditional blocks and conditional
  choices. Globals hold booleans, safe integers and ID strings. A tracked item
  has one owner variable with a cast ID, or `""` for unowned. A tracked memory
  is a boolean assigned to a character. Set both before a divert rejoins a route.
- Use the standard localized line and cast tags, for example
  `dialogue.line.ben_bowl # speaker:ben # to:nell # expression:sheepish`.
  A choice looks like `* [dialogue.choice.mix # action:mix] -> first_mix`.
  Mark a deliberate silence action with `# silence:true` inside the brackets.
  The runtime maps it to `idle: true`. Use `+` for a repeatable choice.
  Give every playing state exactly one idle action through the game rules.
- Write a matching flat key in every locale table for each line and choice.
  A key can recur with the same tags. Use a divert to a knot or explicitly
  finish a route with `-> END`. The compiler accepts this localized Ink subset.

```sh
node harness/skills/ga-narrative/tools/compile-dialogue.mjs <package>
node harness/skills/ga-narrative/tools/compile-dialogue.mjs <package> --check
```

Packages without `dialogue-runtime.json` continue to use the per-knot `dialogue()`
adapter documented in [Dialogue production](../references/dialogue-production.md).

## Connect to the game

In `rules.source.js`, call `storyRuntime.start(seed, initialVariables)` from
`rules.init` and store the returned object in the shared game state. Return its
`choices` from `rules.actions` and replace the object in `rules.apply` with the
result of `storyRuntime.choose(state.story, action.id)`. The optional third
argument supplies typed game-rule inputs for the transition after Ink accepts
the offered choice.

Draw from `scene`, `lines`, `inventory`, `memory` and the variables the scene needs.
Each line carries a key, speaker, expression and optional listener. View controls
for stepping through or skipping subtitles leave the game turn unchanged. Resolve
the keys in the active locale as the view redraws. Derive win and loss from game
rules using the story's `ended` flag and the relevant state.

Save the shared game state with the kernel's ordinary snapshot API. The story
object includes the Ink cursor, variables, visits, RNG and current choices.
An identity ties the save to the exact compiled program and runtime. Persist
a cosmetic subtitle cursor alongside a browser save if the player needs to
resume on the specific subtitle they were reading. Keep the Ink save and private
variables out of policy observations. Expose only the game's decision-time view.

## Play and replay the example

```sh
fixture=$(node harness/cli/test/fixtures/dialogue-bakery/setup.mjs)
node harness/cli/ga.mjs serve "$fixture"
node --test --test-concurrency=1 harness/cli/test/dialogue-runtime.test.mjs
```

The bakery fixture uses the room-management cast and line set. Its initial choice
can leave the ticket with Nell, Ben or Mia. After the bake bench routes rejoin
at the pickup hatch, the holder changes both the line and legal handoff. The
player can serve Mia on each route or run out of time. The replays test both
locales and both viewports, including saves transferred between hosts.
