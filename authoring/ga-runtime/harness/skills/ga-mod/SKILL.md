---
name: ga-mod
description: Turn something a player wants to learn into a challenge that installs into a game they already own (Minecraft, Civilization VI, Cities: Skylines, GTA V on FiveM, Stardew Valley, Terraria, Skyrim), either as a new mod or added onto a mod they already use. Use when the user asks for a mod, world, scenario or content pack for one of those games, or wants knowledge added to an existing mod. Not for browser games; not for quizzes.
---

# Learn inside a game you already play

The player either names a subject ("supply chains") or a game ("I have Minecraft, can it teach
circuits?"). Both paths end with one challenge that runs inside the real game, where the player
decides, the game shows the consequence, and a changed situation tests the same idea again.
Quizzes, narrated lessons and pass buttons never stand in for that feedback.

Run the CLI from the workspace with `npx ga` (or `node harness/cli/ga.mjs` in the source checkout).

## What each game gets

| Game | Package | Builds on | Challenge |
| --- | --- | --- | --- |
| Minecraft Java 1.21.1 | world save + data pack | NeoForge + Create 6.0 (or vanilla) | `mine-dispatch`, `redstone-gate` |
| Civilization VI | gameplay mod (Lua) | Gathering Storm | `granary-or-trade-route` |
| Cities: Skylines | source mod the game compiles | the base game | `port-congestion` |
| GTA V | FiveM server resource (Lua) | a FiveM server | `depot-dispatch` |
| Stardew Valley 1.6 | content pack | SMAPI + Content Patcher | `market-day` |
| Terraria | mod source, built once in tModLoader | tModLoader 1.4.4 | `material-survey` |
| Skyrim SE | quest plugin | — | planned: needs the Creation Kit (Windows) to compile scripts and save the plugin |

## 1. Read the request

Use the user's own words. Write `request.json`:

```json
{ "schemaVersion": 1, "entry": "topic", "locale": "en", "topic": "supply chains", "notes": "can't tell whether to add vans or bays", "ownedGames": ["minecraft"] }
```

`entry` is `topic` or `game`; a game request adds `gameId` (and `edition` if they said it).
Run `npx ga mod match request.json`. Every matching term counts, so the user's notes about what
confuses them help pick the right challenge.

- `agent-can-generate`: a generator exists. Continue below.
- `planned`: the game is on the roadmap. Say so plainly and keep the request.
- `no-match` / `topic-not-covered`: the subject is outside the current templates. Offer a narrower
  subject that fits a template, or sketch the mechanic you would need, and say it cannot be built yet.

When the request names a game, never switch games without asking.

## 2. Make the workspace

A new mod:

```sh
npx ga mod init request.json my-challenge                  # best fit, or --template <id>
```

On top of a mod the player already uses (a folder or a ZIP of it):

```sh
npx ga mod remix request.json ./Their-Mod my-challenge
```

`remix` works out the game from the files (`pack.mcmeta`, a Content Patcher manifest,
`fxmanifest.lua`, a `.modinfo`, `build.txt` with a `.csproj`, or `Source/*.cs` with an `IUserMod`),
refuses a mod for a different game than the request, and copies it into `base/`. The build keeps
their files byte for byte and adds the challenge beside them: a second data pack in the world, extra
Content Patcher changes (or, for a pack on an older `Format`, a companion pack that depends on it),
`ga_`-prefixed scripts in the FiveM resource, a new mod ID and gameplay script in the `.modinfo`,
extra C# under `Source/GameAnything/`, or items inside their tModLoader mod. If `base/` changes
afterwards, `plan` fails until `remix` runs again.

Either way the workspace has `request.json`, `design/knowledge.json`, `plan.json` and `parameters.json`.

- **Knowledge.** Keep every rule sourced, with its boundary and the misconception it targets. If
  the user's subject needs a different rule, edit the rule and its source; do not invent sources.
- **Parameters.** Change only what the template's `parameters` allow (`template.json`). Shape
  them so the wrong choice has a visible cost and each round moves the situation.
- **Plan.** `bindings` tie each rule ID to an action, state change, feedback and counterexample.

Run `npx ga mod plan my-challenge` until it passes.

## 3. Build and hand over

```sh
npx ga mod build my-challenge
npx ga mod verify my-challenge
```

`build` writes `builds/<sha256>/player.zip` with `INSTALL.md` inside (what to install first, where
the files go, what to pick in the game, the first minute, how to remove it). The same plan always
gives the same bytes. `verify` runs the content checks for that game (world and data pack format,
function lint, Lua and C# structure, `.modinfo` file lists, quest chains, localization) and then
the in-game record. It reports `not_run` until someone has played this exact ZIP. Tell the user
that plainly, give them the ZIP path and the steps from `INSTALL.md`, and ask them to fill
`qa/<sha256>/host-check.json` (install, start, decision, counterexample, replay, transfer) with
what they saw. A changed build has a new digest and needs a new run.

Never mark a step passed without having seen it in the game, and never call a package tested
because the content checks passed.

## 4. Publishing

Builds stay on the user's computer. GameHub lists every challenge under "Learn inside games you
already play"; a download appears only through a release folder `mod-releases/<release-id>/`
(release.json, player.zip, INSTALL.md, host-check.json, listed in `mod-releases/index.json`), and
only when every in-game step passed for that ZIP.
