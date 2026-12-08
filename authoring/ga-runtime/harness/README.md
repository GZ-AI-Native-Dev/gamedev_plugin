# Game-Anything Harness

Game-Anything turns any body of knowledge into an original browser game people want to
play and agents can train in headlessly. Both share the rules, seeds and rewards.
Deciding rules come from the domain or the project's own specification. The installed package includes the playable
`room-management` template for a first run.

Begin with the
[entry skill](skills/game-anything/SKILL.md). Choose a template and a compatible
style pack or project art direction. Preview packs can
guide the style review, greybox and provisional slice. Record the pack status and the
owner’s decision on the style. Check pack approval when applying the release contract. A genre template is an
optional, verified shortcut: start from one when it fits the activity, otherwise build from
the genre card and an engine template. Every game follows the
[product rules](skills/game-anything/references/product-rules.md); every agent follows the
[working rules](skills/game-anything/references/working-rules.md).

## Install on Windows

Use WSL with `Node.js` and `Chromium` installed inside the distribution. Run the Bash
installer and the harness from the WSL Linux filesystem. The workspace installer and
host-session scripts use Unix shell commands and symlinks. Native Windows installation
is unverified.

## Make the first playable build

1. **Clarify.** Ask one short round in the owner's language. Pick an activity, an original
   premise, a template that fits the activity and a style pack the owner can inspect. Show the team
   that fits the game and the tools available on this host. Settle players, scope, devices
   and language defaults. Keep their exact prompt and reply in
   `requirements.json.userWords` and map their decisions to stable requirement IDs. Mark
   delegated defaults `assumed`. Open the governing source for rules that shape the pitch
   or a safety-sensitive target and record their IDs, scope and limitations.
   Run `ga spec-check <dir> --lint` when the contract is frozen.
2. **Approve the style across supported platforms and locales.** Show the title, camera, objects and interface
   at each platform’s review size and in each shipped language. List the stills in
   `production/evidence/target-set.json` and run `ga checkpoint <dir> style`. Record the
   owner's exact verdict in `production/checkpoints.json`. Build the expanded art package
   during the greybox and slice. [Checkpoint commands](#checkpoint-commands)
3. **Start from a template.** Use [activity first](skills/ga-game-design/references/activity-first.md).
   After the owner approves the style, use `ga init <dir> --adopt --id <id> --title "<title>"` with the
   selected template or engine and style to add the template alongside the existing work.
   Keep the useful controls, input feedback and reset. Replace the sample's setting, rules and
   outcomes. Pick the rules that change the player's decisions, record their sources and
   accuracy boundaries, and give each a stable ID in `design/knowledge.json`.
4. **Have the owner play the first two minutes.** Run `ga checkpoint <dir> greybox`. Teach
   the player to act. Show the goal, prompt the first action at the object, show what changed
   and cue the next move. A short explanation belongs at the decision it helps. Play
   through a result and retry. Record the first-minute observation and the owner's verdict.
   [Play-first acceptance](skills/game-anything/references/acceptance.md)
5. **Finish a complete, clear, replayable slice.** Carry the approved art and input into the
   opening, mid-play and ending. Give players a worthwhile reason to try another route or
   run. Watch a newcomer use the normal opening.
6. **Play and revise with the owner.** Share the slice and plan two or three rounds on revisions
   they can play. Record exact feedback, requirement IDs, the build, fixes and retests.
   Accept the release on the build the owner played. Add larger releases as playable data
   increments. Explicitly authorized unattended work can be provisional, with verdicts pending.

## Checkpoint commands

```sh
ga checkpoint <dir> style
ga checkpoint <dir> style --revision <revision> --verdict approve --note "<owner's exact words>"
ga init <dir> --adopt --id <id> --title "<title>" --template <family> --style <pack>
ga checkpoint <dir> greybox
ga checkpoint <dir> greybox --revision <revision> --verdict approve --note "<owner's exact words>"
```

For the style review, start with `id`, `title` and `version` in `ga.json`. Save
`production/evidence/target-set.json` with four package-relative paths to PNG, JPEG or
WebP images at the listed pixel dimensions.

```json
[
  {"width":1280,"height":800,"locale":"zh-CN","path":"production/evidence/target-desktop-zh-CN.png"},
  {"width":1280,"height":800,"locale":"en","path":"production/evidence/target-desktop-en.png"},
  {"width":390,"height":844,"locale":"zh-CN","path":"production/evidence/target-phone-zh-CN.png"},
  {"width":390,"height":844,"locale":"en","path":"production/evidence/target-phone-en.png"}
]
```

Open the printed loopback URL and keep the process running during review. All four images
share one revision. Copy that revision when recording the owner's actual response. The
first verdict creates `production/checkpoints.json`, and later verdicts append to it.
When the owner asks for changes, open a new review. Use `--target-set <package-relative JSON>`
for a custom set path and repeat the flag when recording.
Use `production/evidence/target.png` or `--still <package-relative image>` for a single-still review.

After approval, use matching `id` and `title` with `ga init --adopt`. It preserves
requirements, the brief and existing files in `design/` and `production/`, and fills in
the playable manifest. Resolve any reported file collision before retrying. Greybox needs
an HTML entry and serves a snapshot in the shipped languages.

### Style review scaffold

From a workspace with Game-Anything installed, choose an ID, title, declared claims,
platforms and locales. This example uses one English desktop mock-up for an abstract
puzzle. Replace the settings and sample contract with the approved brief and the
requester's exact words before asking for a verdict.

```sh
GAME=turning-tiles
mkdir "$GAME"
mkdir -p "$GAME/production/evidence"
cat > "$GAME/ga.json" <<'JSON'
{
  "id": "turning-tiles",
  "title": "Turning Tiles",
  "version": "0.1.0",
  "claims": { "knowledge": false, "agents": false },
  "platforms": ["desktop"],
  "i18n": { "locales": ["en"], "default": "en" }
}
JSON
cat > "$GAME/requirements.json" <<'JSON'
{
  "version": 1,
  "frozen": false,
  "userWords": "",
  "requirements": [
    {
      "id": "R1",
      "source": "user",
      "quote": "",
      "check": { "kind": "visual" }
    }
  ]
}
JSON
cat > "$GAME/production/evidence/target-set.json" <<'JSON'
[
  { "width": 1280, "height": 800, "locale": "en", "path": "production/evidence/style-en.png" }
]
JSON
```

Put the mock-up of the game screen at the listed path. Supply distinct images and entries for
every declared platform and locale. Add the brief's requirement and exact quote, fill
`userWords`, and set `frozen` to `true` after agreement. The CLI should then accept this sequence.

```sh
npx ga spec-check "$GAME" --lint
npx ga checkpoint "$GAME" style
```

Record the real decision against the printed revision using
`--revision <revision> --verdict approve|revise --note "<verbatim response>"`.
After approval, run:

```sh
npx ga init "$GAME" --adopt --id turning-tiles --title "Turning Tiles" --style none
npx ga spec-check "$GAME" --lint
npx ga serve "$GAME"
```

Replace the template's sample mechanics, copy and game art with the approved design. Keep
the evidence and requirements together with the approved style mock-ups. The adoption command preserves them.

## Default verification

Run `ga verify <dir>` for a single game. Its six results cover playability, newcomer
comprehension, visual quality, fairness, rule fidelity and reproducible training.
The contract check `spec` also verifies the owner's requirements. Use `--details` to see each
suite under its headline or `--only <suite>` for one diagnostic.

| Player check | Evidence measured by the suites |
| --- | --- |
| Opens and plays | `launch`, `render`, `input`, `restart`, `coreLoop`, `i18n` and `feel`. Reach a result and retry. Check live input feedback and localized layouts. |
| A newcomer knows what to do | `onboarding`, `readability`, `copy`, `firstlook`, `blind`, `ux` and `notext`. Watch a first run with normal guidance. Check touch targets, consequences and nonverbal cues. |
| Looks good in the chosen style | `art`, `assets`, `anim`, `world` and `life`. Compare live play with the approved look. Check staging, motion, reduced motion and asset provenance. |
| Fun and fair | `outcome`, `difficulty`, `blind`, `dominance` and `coverage`. Compare informed and random play, test action-family shortcuts, and exercise the declared rules and content on held-out tasks. |
| Real rules decide the outcome | `groundTruth` checks the cited rules and their boundaries. Learning claims also need measured play, ablation and transfer. |
| Replays reliably and agents can train | `determinism`, `env` and `mastery`. Reproduce the build from its seed and actions and compare frozen policies on the same held-out tasks. |

Rules and agent checks apply by default. `claims.knowledge: false` makes `groundTruth`
and rule coverage inapplicable. `claims.agents: false` makes `determinism`, `env`,
`mastery` and headless `coverage` inapplicable.
The manifest can describe text-driven play, non-spatial play, scripted choices, scene or cast motion,
and the UX signals that apply to its mechanics. Declared exemptions report `NOT_APPLICABLE`
with a reason. Missing evidence for an applicable check stays pending or fails.
[Game API and suite declarations](kits/schemas/game-api.md#default-suite-declarations)

Browser verification still uses the lightweight Game API to inspect play and reset the game.
Complete runs write `qa/verification.json`. Diagnostic `--only` runs write reports under
`qa/subsets/`. Use `--evidence-dir <dir>` to keep verification and its evidence outside
the distributable package. Use `--json` to print the complete report.

The live art checks still gate. If you supply a screenshot reference board in `design/refs`,
the relative colourfulness check uses fresh gameplay frames.

### Review local agent policies

Run `ga trust <dir> --list` to see the declared policies and the files to review. Review the
code and its dependencies before running `ga trust <dir>`. Use `--policy <name>` to approve
one declaration and `--revoke` to remove approvals. The store is `$GA_TRUST_STORE` or
`~/.config/game-anything/trusted-policies.json`, outside the package. Approvals belong to that
package directory and require the recorded SHA-256 hashes to match. Move or copy a package and review
it at its new location.

Run `ga verify <dir>` locally after approval. The suite details record which policies ran
and their hashes. Policy subprocesses have your local permissions. For relative ESM imports,
review includes the transitive imports. For CommonJS, Python or other loaders whose dependencies
cannot be enumerated, `--list` includes the package tree, excluding generated verification
outputs and interpreter caches. Use package-relative paths for policy dependencies. The
`--trusted-package` flag still grants approval for one run. Community CI does not use local approvals.

## Catalogue profile

For the house catalogue, start from familiar inland locations unless the brief selects
another setting. Capture desktop 1280×800 and phone 390×844 openings in English and
Simplified Chinese plus mid-play and result for the visual review.


Run `ga verify <dir> --profile portfolio` when curating games for a catalogue. This also
requires both claims and both `en` and `zh-CN`. It checks `production` when the package
declares a workflow or supplies its production milestone table. It also checks the working art record,
including at least ten references, five polish rounds and
an independent verdict. It compares the game with the workspace's Hub launch entries and
entries listed in its `registry.json`. Three matches across the five catalogue IDs and title
words fail. A shared `look.style` key or three shared descriptive look axes also fail.
The `ga.json.catalogue` fields are `setting`, `era`, `coreVerb`, `layout` and
`paletteFamily`. Use hyphen-separated ASCII letters and digits, such as `print-shop`.
IDs compare after NFKC normalization, trimming and lowercasing.
[Manifest schema](kits/schemas/ga.schema.json)

## Style and first look

When a game pins a built-in `style.pack`, STYLE003/004 enforce the pack's tokens and
kit. A hand-built look can use `style.source: "project"`. STYLE003/004 report
NOT_APPLICABLE for project styles. The pack's style label is advisory when the game
uses a different `look.style`. Set the top-level manifest field `"stylePackFidelity": true`
to require the label to match. Pack dimension and pin integrity still gate.

Write one intent sentence for each of the five fields under `ga.json.firstlook.<locale>`.
They are `about`, `goal`, `firstAction`, `confirmed` and `nextAction`. For example, `"goal": "Get every
cargo boat through the lock before dusk."` Existing phrase arrays remain valid.
A deterministic match passes immediately. With `--firstlook-provider <host>`, an
unmatched answer goes to the selected `codex`, `claude` or `command:<argv>` host for a
structured semantic verdict with a reason. The host must reject a planted wrong
answer before its verdicts count.

## Local first-look review

Run `ga verify <dir> --only firstlook --json` to capture the opening and first-action response
in the shipped languages. The report gives the current build, opening contract and image hashes.
Show each image to an independent newcomer without the expected answers. On each opening,
ask what it's about, what their goal is and what they'd do first. On each response, ask what
changed and what they'd do next. Use the newcomer's exact answers.

Write `qa/firstlook.json` with `version: 1`, the report's `buildDigest` and
`contractSha256`, a `reviewer` name, and `screens[locale][phase]` entries. Each entry
keeps the report row's `screenshot` and `sha256`. Set `answers` to
`{about, goal, firstAction}` for `opening` and `{confirmed, nextAction}` for `after`.
Re-run the same command or full verification. Keep the PNGs local with the reviewed build.
An operator can use `--firstlook-provider <host>` to send the screenshots to an
independent model for the same questions and scoring. [Review hosts](../integrations/HOSTS.md#model-hosts) · [Visual comparison](skills/ga-art-review/references/visual-judge.md)

## Learning and agent evidence

1. Open the sources for every rule that decides an outcome. In `design/knowledge.json`, record
   the real number or behaviour, citation, accuracy boundary and verification case. Have a
   domain reviewer check the normal case, the boundary and a tempting mistake on the build.
   [Domain sourcing](skills/ga-domain/SKILL.md)
2. For a learning claim, have the same person play five comparable runs. Choose a score that improves upward and
   define the domain mistakes before the first run. Record the conditions, traces and scores.
   In a test copy, randomize the deciding rules. Run informed and comparison policies on the
   same seed set and measure their score gap with the real and randomized rules. The real rules
   should give informed play an advantage that disappears in the randomized test. After play,
   the owner is the first person to take a short transfer quiz outside the game. Ask about a
   fresh case with the same underlying rule. Keep what the owner answered and how it was assessed.
3. For the agent claim, follow the environment evidence contract below and keep a
   [run card](agent-api/docs/RUN_CARD.md). Agent improvement runs are optional.

Save the ground-truth summary in `qa/ground-truth.json`. Set `version` to 1 and use `buildDigest`
from `ga build-id <dir>`. Include `domainReviewer` and the rule cases. For a learning claim, include the `player` and the evidence below. Record `run1`
and `run5` with `score`, `mistakes` and an `evidence` path relative to the package in each. Include
`ablation` with `normalGap`, `randomizedGap` and its reproducible `evidence`.
Record `transfer` with `owner`, `first: true` and the actual attempt's `evidence`.
The machine checks the record and measured direction. The domain reviewer checks the cited rules
and the underlying evidence. Store consented evidence locally.

## Contracts and release checks

- Browser play exposes [the Game API](kits/schemas/game-api.md). The template supplies the
  headless interface. Both use the same deterministic rules. Adapt the capability card,
  tasks, difficulty, train and held-out splits, observations and terminal outcome checks to
  the domain. Keep hidden state and solutions out of policy inputs. Record the legal
  actions, rewards, random and informed baselines, and exact commands and seeds in
  `env-card.md`. Accept the sandbox on reproducibility and task quality.
- Declare one or more BCP-47 locales and a default in `ga.json.i18n`. When omitted, the
  entry's HTML `lang` or the sole file in `game/i18n` gives the one required locale.
  Declared locale tables must ship with DOM games. Test opening, decisions, result and retry
  with each shipped language. `?lang=` selects the language.
- Set `platforms` to `["desktop"]`, `["phone"]` or both. Omission tests both.
  `orientation` can be `portrait`, `landscape` or `any`. Standard review sizes are desktop
  1280×800 and phone 390×844. Post-input staging adds a 320px narrow check for supported phones.
- A canvas-only web export declares `"presentation": "canvas"` and provides a live input
  witness. DOM copy, readability, and the text portions of locale and onboarding checks
  report `NOT_APPLICABLE`. Play and review the rendered game as usual.
  [Web export contract](kits/engine-templates/README.md)
- A change to the build makes old review results stale. Keep the owner's acceptance
  alongside the actual check results.
- Check implementation fidelity against the deciding rules and cases. Use the author's
  specification for external or fictional rule packs. Collect repeated play, ablation and
  outside-game transfer evidence for claims that players learn from play.
  [Ground-truth evidence](#learning-and-agent-evidence)
- `ga verify <dir> --profile portfolio` runs the catalogue requirements.
  Publish only on request with the relevant release evidence. Give the owner a launch URL,
  locale links, the headless command and capability card, and the evidence for the build.

For current-build review and registry steps, see the [submission procedure](../CONTRIBUTING.md#submission-steps).

## Host adapters

Run `bash scripts/install.sh <workspace>`. One install serves every supported host: it writes
`AGENTS.md`, the files that import it, and skill copies in the locations shown in the
[host guide](../integrations/HOSTS.md).

Run `ga session <review|art-review|blind> <game> --host <host> --run --trusted-package` for a fresh
CLI session. Use the builder identity via `--builder <id>` for requirement and art review.
`--model <name>` is optional. Use `--host manual` to prepare the prompt and ticket for a
fresh session in the same host, then import it with `ga session <kind> <game> --finish <session.json>`.
[Host guide](../integrations/HOSTS.md)

## Skills for specific work

- [Game design](skills/ga-game-design/SKILL.md) chooses the activity and original loop.
- [Domain sourcing](skills/ga-domain/SKILL.md) ties rules and their limits to the decisions they change.
- [Build](skills/ga-build/SKILL.md) and [environment](skills/ga-environment/SKILL.md) define the browser and headless interfaces.
- [Production](skills/ga-production/SKILL.md) keeps playable milestones easy to resume.
- [Mods](skills/ga-mod/SKILL.md) builds a challenge into a game the player already owns, or into a mod they already use.
- Use [art direction](skills/ga-art-direction/SKILL.md), [onboarding](skills/ga-ux-flow/SKILL.md), [narrative](skills/ga-narrative/SKILL.md), [audio](skills/ga-audio/SKILL.md) and [level design](skills/ga-level-design/SKILL.md) when the build needs that craft.
- [Art polish](skills/ga-art-polish/SKILL.md), [art review](skills/ga-art-review/SKILL.md),
  [requirements review](skills/ga-review/SKILL.md) and [first play](skills/ga-blind-playtest/SKILL.md) have evidence rubrics.
