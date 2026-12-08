# Game API (`window.__GA__`, version 1)

Every Game-Anything game exposes this object as soon as its rules and initial state are ready.
The view can finish drawing after the API is available. Browser rules checks use this API.
Rendering and input checks also inspect or operate the live page. Inputs and returned data are
plain JSON.

```js
window.__GA__ = {
  version: 1,
  reset(seed),          // start a fresh episode with this integer seed; also used by restart
  state(),              // full observable state, JSON-serialisable, no functions, no NaN/Infinity
  status(),             // 'playing' | 'won' | 'lost'
  legalActions(),       // array of actions available now; each is { id: string, label?: string, idle?: true, type?: string }
                        // `type` groups same-function actions (approve-3, approve-7 → 'approve'); default: id minus a trailing -number
                        // never empty while status() === 'playing'; exactly one action has idle: true
                        // and means "do nothing / let time pass" (end the day, wait a tick, ...)
  step(action),         // apply one action (object from legalActions or its id)
  progress(),           // 0..1 heuristic of how close the player is to winning (for search agents)
  snapshot(),           // JSON copy of everything needed to resume
  restore(snap),        // resume from a snapshot exactly
  actionTags(action),   // knowledge tags for an action: ['K1:follow'], ['K2:violate'], [] ...
  phase(),              // id of the beat being played now, matching design/levels.json beats[].id
};
```

## Package metadata

Use `domain` for the rules that ground the game and `knowledgeGoal` for the player decision
that improves with practice. Existing `subject` values are read as an alias for `domain`.
Use requirement source `domain` when a result depends on a real
rule. Older contracts may use `learning`. In the internal rule map, use `player` for the
intended player. Existing maps may use `learner`. Keep rule IDs, requirements, owner words,
and replays intact when changing metadata.

## Rules

- **Determinism.** Given the same seed and the same action ids, `state()` must be identical.
  Use the kernel’s seeded RNG for rule decisions and keep render time out of the rules.
- **Rules are code.** `step` decides outcomes with deterministic rules. State updates synchronously.
  The view may finish animating later.
- **Draw from state.** Render in a `requestAnimationFrame` loop that reads
  the state. `step` applies the transition without waiting for the view.
- **Real input goes through the same rules.** For the v1 input witness, expose DOM controls
  carrying `data-ga-action="<id>"` for every legal action. `ga` clicks them to test the input path.
  Use the live input witness below for controls such as pointer lock, timed keys and text entry.
- **Knowledge tags are honest.** An action is tagged `K:violate` when choosing it acts out the
  misconception recorded for rule `K` in `design/knowledge.json`, and `K:follow` when it applies
  the rule correctly. Untagged actions are neutral. `ga verify` uses these tags to measure the
  knowledge-ablation difference in tested policies. The spec reviewer checks the tags against
  the knowledge map.
- **URL parameters.** `?seed=N` fixes the seed. Use `?fast=1` to skip or shorten animations during automated runs.

## Default suite declarations

Declare the shipped languages with `i18n.locales` and `i18n.default`, and the supported
devices with `platforms` and `orientation`. The suites use these profiles for layout,
interaction and rendering. A suite result can report `NOT_APPLICABLE` with the
manifest reason. Required evidence that cannot be measured stays pending or fails.

| Suite | Evidence and applicable scope |
| --- | --- |
| `feel` | The p95 visible acknowledgement must be at most 100 ms, with three trials per sampled action family in each of three rounds. Verify real clicks and taps. A DOM game without click targets can supply `inputWitness` cases that time the final gesture in each case. Use visible control changes, tagged feedback, semantic status or output elements, or an inspectable world canvas. Canvas-only exports still verify live input and bypass this DOM latency probe. |
| `ux` | Test viewport fit, unobstructed controls, 44×44 CSS px touch targets and 8 px spacing. Phone geometry applies on supported phones. Annotate previewable outcomes (`data-ga-preview`), numeric deltas, turn limits, and loss warnings and causes. For a localized qualitative preview, pair visible copy with `data-ga-impact="low"`, `medium` or `high`. |
| `notext` | Hide text and compare visible action marks, 300 ms response and distinct win/loss frames. Set `notext.textDriven: true` if manipulating or reading text is the game mechanic. Use `notext.endings: "single"` when one terminal outcome class exists. The ending comparison is inapplicable when sampling finds that single class. |
| `world` | Check a spatial scene, board or field. Mark a CSS-painted DOM play surface with `data-ga-world-surface`. Set `world.layout: "non-spatial"` if play has no spatial surface. A text-driven game retains the spatial checks where applicable and has no world copy budget. Canvas-only exports use the live input witness for controls and retain the scene coverage check. |
| `life` | Check idle compositor motion for `life.cast: "scene"`. Set `"solo"` or `"ensemble"` to check a visible cast and its reactions. Existing games that publish `__GA_LIFE__` without a cast declaration keep ensemble checks. Declare `life.dialogue` (`none`, `barks` or `npc-exchange`) and `life.depth` (`flat` or `spatial`) to match the scene. Solo defaults to no dialogue and flat composition. Ensemble defaults to reciprocal NPC dialogue and spatial depth. |
| `dominance` | Bias play toward each observed action family while retaining the legal random fallback. A family that wins at least 50% of at least 40 sampled episodes fails. Set `balance.strategy: "scripted"` for a forced sequence. Surviving alternatives in the sampled decisions contradict that declaration. |
| `coverage` | Require each knowledge rule and declared content ID to appear in completed episodes over four held-out seeds per scenario and difficulty for each sampled policy. For levels, branches or encounters, list `coverage.content` IDs and tag their executed transitions as `content:<id>`. `claims.knowledge: false` exempts rule coverage and keeps separately declared content applicable. `claims.agents: false` exempts headless coverage. |
| `mastery` | Compare two to five frozen `mastery.checkpoints` on 64 paired held-out seeds, with the same task and seating at each checkpoint. The lower bound of the paired 95% success-difference interval must exceed zero. The default compares random with a trusted informed baseline or the harness's train-only policy. This measures policies' ability to succeed on the tasks. `claims.agents: false` exempts the suite. |
| `production` | Use `--profile portfolio` for artifact and milestone checks. A named `workflow` or `production/milestones.json` opts into the contract. The milestone table requires its workflow ID even if all other artifacts are present. |

`ux.consequences: "reaction"` marks actions with no advance preview. Set
`ux.numericMeters: false` and `ux.turnLimits: false` when there are no numeric deltas
or per-turn charges to disclose. `ux.loss: "event"` checks the visible `data-ga-cause`
on reproduced losses, while `ux.loss: "none"` requires that sampled episodes do not
lose. The default loss model checks threshold and deadline warnings and named causes.
The DOM `ux` and text-hide probes are inapplicable for declared canvas-only exports.

If a deadline is displayed in a separate clock, link its visible element from the
meter with `aria-describedby`. A turn-based game can use
`data-ga-deadline-display="last-turn"` when the displayed final playable turn is one
less than the numeric terminal threshold. The verifier must observe that exact
transition and still read the actual meter value, target and warning. A cause element
may start hidden while the normal-speed ending plays. The loss probe observes its
reveal before judging the cause.

Use [`ga trust <dir>`](../../README.md#review-local-agent-policies) after reviewing package-local
policies and their dependencies. `--trusted-package` grants approval for one run.
Coverage always samples legal-random play and lists any deferred local policies.
A missing applicable coverage target stays pending until all necessary declared
policies have been sampled.
An explicit mastery checkpoint can name the built-in `random`, `idle` or `trained`
policy, `informed` for the manifest baseline, or a package-relative executable.

[Manifest schema](ga.schema.json)

## Live input witness

Declare `ga.json.inputWitness = {version: 2, cases: [...]}`. Each case has a unique
`id`, an optional `seed`, an ordered array of `events` and an `expect` condition.
The verifier opens a fresh page in live mode and uses normal browser input. It
records the inputs, their dispatch times, and the observable value before and
after play. The expected observation must change after input.

| Event `kind` | Fields |
|---|---|
| `click` | `target` selector and optional element-relative `x`, `y`. |
| `key` | `key` using the browser driver's key names, optional focus `target`, and optional `phase` (`press`, `down` or `up`). |
| `axis` | Viewport coordinates `x`, `y`, `toX`, `toY` for a drag on an on-screen analog control. |
| `pointer` | Viewport coordinates `x`, `y` for mouse movement, including movement while pointer lock is active. |
| `submit` | Input `target`, literal `text`, and optional submit `button` selector. Omit `button` to press Enter. |
| `joint` | At least two gestures in `inputs` with distinct `seat` names. The application receives the gestures at its normal controls and resolves the round. |

An event may record a `seat` and a nondecreasing `atMs` offset from case start.
The dispatcher waits until that time, subject to browser scheduling. An optional
`when` condition waits for a real readiness signal before acting. Use
`{source: "state", path: ["round", "accepted"], equals: true}` to read an
observable state property, or `{source: "pointerLock", target: "#arena", equals: true}`
to check actual browser capture. Conditions can use a numeric `atLeast`. The
final expectation can use `changes: true` when the precise next value varies.
Pointer-lock witnesses use the full browser rather than its lightweight headless shell when the default engine is selected.

## Visible world and art stage

Put both `data-ga-world` and `data-ga-art-stage` on the visible scene wrapper around
the renderer and its world-space controls. Give the document roots and scene wrapper
viewport-height boxes when the renderer uses fixed positioning. For example, use
`min-height: 100dvh` on the roots and `position: fixed; inset: 0` on the wrapper.
Separate HUD layers can remain siblings of the wrapper. Mark HUD and meter layers with
`data-ga-hud` and `data-ga-meter`. Place each interactive target on a visible object and use
`data-ga-world-object` for its world-object witness when applicable. Keep the marker visible
with text hidden. The `notext` gate tests sampled non-idle actions for a visible non-text mark,
a change in world pixels within 300 ms, and distinguishable win and loss frames. Tag the
actual world wrapper so the gate can measure the scene separately from the HUD.

The `world` gate defaults to median coverage of at least 60% on desktop and 50% on phone
with a 45% floor per sampled frame. At least 60% of sampled actions must be on-world, and
the text budget is 80 words at the median and 140 at most in any sampled frame. The gate
counts English words and CJK reading units. Each other declared language uses the
corresponding script-aware reading units. Manifest overrides can tighten these limits.
[World sampling](../../cli/lib/art.mjs) · [Text-hidden checks](../../cli/lib/notext.mjs)

## Visible cast and staging

Publish the latest rendered cast using `window.__GA_LIFE__()`. Give each actor a stable ID,
player or NPC role, projected head and pixel height, current pose, pose revision and the
action ID for a visible reaction. Return the depth basis from the same projection used to
draw the world. Anchor portrait dialogue to the visible speaker. The `life` gate samples
normal-speed play, checks responses within 300 ms, and looks for barks and a reciprocal
NPC conversation. The witness belongs to the view. [Life kit and witness contract](../../skills/ga-build/kit/life/README.md#gate-witness)

Use `life.dialogueSampleStartMs` to locate a longer staged opening's dialogue beat.
It adds a 3,600 ms idle dialogue sample starting at the declared offset on a fresh
opening. The standard opening sample and 300 ms action-reaction checks still run.

## Language switching and visual evidence

Declare `ga.json.i18n` with the shipped `locales`, a `default` locale, and
the table directory, which defaults to `game/i18n`. Route player-facing text through those
tables, including HUD, dialogue and accessibility labels. Tables are JSON objects and may
contain nested objects and arrays with matching keys, lengths and leaf types. Both
`?lang=zh-CN` and `?lang=en` must replay the same action IDs and outcomes. The `i18n` gate
samples desktop and phone at phase changes and endings. Set
`i18n.viewports.phone = { "width": 390, "height": 844, "dpr": 3 }` to declare the smallest
supported portrait layout. Set `i18n.viewports.landscape` to `true` or a corresponding viewport
object when landscape is in scope. `i18n.seeds` can identify scenario seeds to replay.

Use `data-ga-locale-switch` on the live language control if the game supplies one. Keep the
episode state, phase, outcome and legal actions when it changes the locale. Update the
document language or `?lang=` and redraw with the target locale. A same-page locale link
or recognized `#locale` button or select also identifies the control to the gate. Live-switch
checks run during the sampled informed replays when a recognized control is visible.

For art capture, `ga.json.shots.visits` can add phase or event shots alongside the fixed ones.
Set a visit to `{ "kind": "phase", "id": "race", "seed": 1001 }` or
`{ "kind": "event", "id": "arrival" }`. An event ID is a string in `state().events`, or its
`kind` or `type` field. Optional `seed` and `policy` select one of the planned replays.
Set `shots.replays` to map seed to browser policy name when a visit needs a specific replay.
The shot command fails when a required visit is absent from its selected run. Reference
counts use `design/references.md` and saved evidence. Palette and detail analysis uses only
saved PNG/JPEG files directly under `design/refs/`. Find the analyzed files in
`details.shots.details.board[].file` of the art suite or `details.board[].file` of the
standalone screenshot comparison.

<a id="headless-environment-required-for-verified-packages-version-1"></a>

## Headless environment for agent support (version 1)

Every verified package must run the same rules in the default browser and headless runner. The loader executes
`game/ga-kernel.js` and `game/rules.js` in a VM with a minimal `window`. A classic rules
script exports `window.GAME_RULES`, or the global named by `ga.json.env.rulesGlobal`.
The older realtime template's `window.Switchyard` is also recognized. A self-contained ES
module may export `rules` or `default` when Node runs with `--experimental-vm-modules`.
Keep rules independent of the DOM, clock and module imports. Legacy kernel packages can still run with their existing actions and full-state observations.
An inline v1 browser API remains usable for browser-only checks. The required `env` gate in
`ga verify` also needs the shared kernel, rules and a complete environment declaration.

The VM has no runtime module imports, filesystem loader or fetch. Keep authored tables in
`game/data/` and validate them in a package-local build script. Embed them deterministically in
`game/rules.js` so browser and headless play use the same bytes. Provide a read-only `--check`
that regenerates the expected bytes in memory and fails when the shipped rules differ.
Run the package’s data build check before `ga validate <package> --only env`.

Verified packages declare `ga.json.env` and implement the corresponding `rules.env` hooks.
The browser’s v1 methods retain their signatures. Direct browser input can keep using the discrete kernel actions. A renderer
can restore the raw `state` of any compatible host snapshot or trace frame, including
structured and multiplayer steps.

```json
{
  "env": {
    "version": 1,
    "observationSpace": {
      "type": "object",
      "properties": {
        "stock": { "type": "integer", "minimum": 0 },
        "weather": { "enum": ["sun", "rain"] }
      }
    },
    "actionSpace": {
      "wait": {},
      "order": {
        "params": {
          "type": "object",
          "properties": { "units": { "type": "integer", "minimum": 1, "maximum": 12 } }
        }
      }
    },
    "seats": { "mode": "turn", "ids": ["player", "rival"] },
    "tasks": {
      "difficulties": [0, 1, 2, 3],
      "defaultDifficulty": 1,
      "scenarios": ["solo", "rival"],
      "splits": {
        "train": { "from": 100000, "to": 199999 },
        "heldout": { "from": 400000, "to": 499999 },
        "showcase": { "from": 700000, "to": 709999 }
      }
    },
    "capabilities": [{
      "id": "resource-allocation",
      "description": "Anticipate uncertain demand while managing a perishable stock budget.",
      "eval": { "split": "heldout", "metrics": ["success", "net cash"] },
      "leakCheck": "Vary hidden demand and rival stock while preserving the seat view."
    }]
  },
  "baselines": { "informed": "agents/informed.mjs" }
}
```

The declared `baselines.informed` path resolves relative to the game package.

Spaces use a small JSON Schema subset. Object keys must appear in `properties` and
are required by default. Use `required` for a subset. Other supported forms are arrays
with `items` and optional `minItems` and `maxItems`, strings with optional
code-point `minLength` and `maxLength`, booleans, integers, finite numbers, and primitive enums. Numeric spaces may specify inclusive `minimum` and `maximum`.
Legal actions expose IDs, the idle flag and the declared parameter space. A move is an
ID string or `{id, params}`. Static parameter bounds must admit valid inputs in each
state where that action is legal.

| Hook | Contract |
|---|---|
| `observe(S, seat)` | Required. Return a JSON projection using the declared observation space. Include only what the practitioner could perceive at that decision. |
| `toText(observation, seat)` | Optional. Describe that seat's public observation in natural language. The hook receives the projected JSON, and the default is formatted JSON. Keep game instructions and public decision cues readable without exposing seeds, answers or other seats' observations. |
| `legal(S, seat)` | Optional. Return the seat's currently available actions. Defaults to `rules.actions(S)`. An inactive seat has an empty legal mask. |
| `seats(S)`, `active(S)` | Optional. `seats` selects a subset of declared IDs for this scenario. By default all declared seats participate, with `player` as the fallback when there is no declaration. In turn mode, `active` selects the current seat and defaults to `S.turn % seats.length`. |
| `apply(S, moves, tools)` | Required in simultaneous mode without a clock. Validate action IDs and declared parameters against the same pre-step state, then resolve all moves in one call and one kernel turn. In turn mode it may be omitted when ordinary `rules.apply` can consume the action, including validated `action.params` if declared. |
| `reward(S, seat)` | Optional. Return this transition's finite scalar reward after the step. Clear any per-step reward fields in every transition. The default is 0 during play and +1, −1 or 0 at a win, loss or draw. |
| `task({seed, split, difficulty, scenario}, random)` | Required with tasks. Return deterministic scenario parameters. `random()` is seeded and returns a number in [0, 1). The split itself should have no gameplay effects. |
| `setup(S, task)` | Required with tasks. Apply the scenario to freshly reset state. Compare adjacent difficulties at the same seeds. Each rung needs distinct effective scenario inputs after setup. The task has the supplied descriptor and the generated `spec`. Ranges are inclusive, disjoint and limited to nonzero uint32 seeds. |
| `verify(S, seat, task)` | Required with tasks. Return `{success, outcome, score, metrics?}` at terminal states. `outcome` is `won`, `lost` or `draw`, and `score` is finite. `task` is null for a legacy reset. The host returns null for a seat without a natural outcome. |
| `counterfactual(S)` | Required by the `env` gate. Supplies the leak check with variants that alter hidden state while preserving what a player can know. Return state variants or `{state, privateTo: [seat, …]}` for secrets visible to other seats. The runtime compares observations, legal masks and active seats. |

The `env` suite requires at least three distinct integer difficulties. It checks adjacent
rungs for effective state changes, runs terminal verifier probes on train and held-out seeds,
and checks a held-out difficulty window in each declared scenario. A random or immediate-reward
greedy policy must have a sampled 20–80% tier and a measurable paired decline from the easiest
to hardest tier. An independently trained verifier-informed probe checks for reversals.
These gate probes use their own train traces. Multi-seat evaluation rotates focal seats across
matched seeds and reports counts and wins per seat. The manifest’s informed arena policy is
evaluated separately. The arena and the gate share the public action sampler.
[Gate implementation](../../cli/lib/envgate.mjs)

An arena policy receives only `{observation, legal}` for its own seat. Its reset seed
is a separate policy RNG seed. Host APIs and raw replays include private state and
belong in the evaluator. Keep held-out seeds, selection records with private details,
future events, and other seats' observations out of policy prompts and public streams.
Disjoint local seed ranges provide reproducibility. A hosted competition must also
isolate submissions from the evaluator's files and seal its evaluation sample.

### Browser replay and environment v2

Keep `window.__GA__.version = 1`. In the manifest, `env.version: 2` enables
separate episode flags. A v2 game and any game with structured actions or joint play
exposes `window.__GA__.env` with synchronous `reset(descriptor)`, `step(envelope)`,
`snapshot()`, `restore(snapshot)` and `hash()`. These methods take and return the
same JSON as the headless runner. The legacy string-action browser path remains for
v1 discrete turn games. The verifier uses a non-default declared scenario and tier
when available, compares the public transition and exact state hash, and checks
continuation by advancing, restoring each runtime's saved state and replaying the move.

For a shared implementation, copy [env-runtime.mjs](../../agent-api/js/env-runtime.mjs) into
the playable build and call `createRuntime(manifest, identity, window.GAKernel, rules)`.
Mount `runtime.api` on `window.__GA__` and `runtime` on `window.__GA__.env`.
The browser may use its own identity for snapshots stored by the browser. To
interchange them with headless snapshots, use the binding in the runner's `describe`
response. The raw kernel snapshot remains available in the envelope's `state`.

V2 views include episode-wide `terminated`, `truncated`, `reason`, and a
`statuses` map with the same fields plus each seat's `status`. An optional
`rules.env.seatStatus(S, seat)` returns `playing`, `won`, `lost` or `draw`
and can finish a seat early. A finished seat receives no further actions and
its subsequent rewards are zero. A terminated seat has a verifier outcome.
An optional positive `env.maxSteps` ends remaining play with reason `step_limit`.
A natural ending at the same boundary takes precedence and reports `game_over`.

A clocked v2 manifest declares `clock: {tickHz, maxTicks?}`. Both values are
positive integers. The zero-based `tick` in views and snapshots counts consumed
simulation ticks. A step can include `advanceTicks` (default 1) and `tick` (default
the current tick). The requested input tick must be in the advancement interval,
and the interval must fit within `maxTicks` when set. The rules supply
`advanceTicks(S, count, tools)` and `inputAtTick(S, moves, tick, tools)`. The runner
validates the entire move batch against its pre-step public action space, advances
to the requested tick, applies the batch while the game is playing, then advances
the remaining ticks while the game is playing. Advancement uses simulation time
and never waits on wall time. Hitting the boundary with play still active reports
`truncated: true` and reason `time_limit`. A truncated seat has a null outcome
and receives any rules reward for the final transition.

Verification reports record `evidenceSet: {id, version, buildDigest}`. The harness
chooses applicable live-input and replay evidence from manifest capabilities.
Missing required evidence is pending. All packages use the six-check flow plus `spec`.
Claims default to true. `claims.knowledge: false` permits omitting `knowledgeGoal` and makes `groundTruth` inapplicable.
An enabled knowledge claim requires a nonempty `knowledgeGoal`.

`claims.agents: false` makes `determinism` and `env` inapplicable. Portfolio release
verification requires both claims and both English and Simplified Chinese.
[Verification and manifest settings](../../README.md#default-verification)

The default verification browser is selected by `GA_BROWSER_ENGINE=chromium`. Set `GA_BROWSER_ENGINE` to `firefox`
or `webkit` for a compatibility run. Launch reports whether the engine is
available, and `ga doctor` reports browser availability separately from the
headless runtime. Browser performance profiling uses the default engine’s CDP interface.

## Local protocol and clients

Use `npx ga env <package>` from the installed workspace for one session over JSON Lines.
Use `--http 0` to print the address of a dedicated loopback HTTP session. The requests below use
`harness/agent-api/examples/market`. Send the same JSON request as the body of `POST /` with `Content-Type: application/json`.

```json
{"id":1,"op":"reset","params":{"seed":100008,"split":"train","difficulty":2}}
{"id":2,"op":"step","params":{"seat":"player","action":"crate-full"}}
{"id":3,"op":"snapshot"}
```

The reply is `{id, result}` or `{id, error: {message}}`. `reset` accepts just `seed`
for a default reset without a generated task. `observe`, `legal` and `verify` take optional
`seat`. Turn-based `step` takes `action` and optional `seat`. Simultaneous `step` takes `moves`, an object
with one move for each active seat. The base view is
`{seat, observation, legal, active, status}`. `step` also returns `rewards`, `outcomes`,
`tags` keyed by seat, and `terminated`. The session supports `describe` for the space
declaration, `restore` with `{snapshot}`, and `close`. Hosts can also run `leak-check` on the current state. A snapshot binds package ID,
version, rules/kernel/declaration digest, task descriptor and raw state.

`observe` supports `{"view":"text"}` and defaults to `"structured"`. Text requires a declared
public observation. `tools` returns an chat-completions-compatible function tool named `act`. Its schema lists
the legal IDs for the requested seat and links each parameter schema to its ID. Call `step`
with the tool arguments as the action. The runner still validates the move. An inactive seat
has an empty tool list. Use `{"legal":false}` for the static tool definition before reset.
`seats` lists the participating seats after reset, including those waiting for their turn.

JS clients in `harness/agent-api/js/ga-env.mjs` expose async methods over both transports.
`harness/agent-api/python/ga_env.py` exposes `reset → (observation, info)` and
`step → (observation, reward, terminated, truncated, info)`, with the legal mask in
`info`. `VecEnv` runs independent rules-runner subprocesses and returns lists in the same
order. Reset finished workers explicitly. For simultaneous play use `stepMoves` or
`step_moves` and read the per-seat results as a host.

The installable `ga-env` package adds `GymEnv`, `register_game`, and optional multi-seat
adapters over that transport. A stable Discrete index is the sorted action ID position.
`info["action_mask"]` has one entry per ID. For parameterized games, select the same index
in the `id` field of the Dict action and fill that action's field in the `params` Dict.
Turn-based multi-seat games use the AEC interface. Simultaneous games use Parallel or its
AEC conversion. They commit one round after every active seat supplies a move.
See the [RL standard](../../agent-api/docs/RL_STANDARD.md) for space encoding, task splits and training.

### Policy evaluation

A JS policy exports `act({observation, legal})` and optional `reset(policySeed)`.
An external policy handles JSON Lines `{op:"reset",policySeed}` and
`{op:"act",observation,legal}` on stdin, replying with JSON `null` for reset and a move
for act. Use stdout for protocol replies. Provider policies `codex` and `claude` launch
the installed CLIs only when explicitly selected, and can use `.prompt.json` files with
`host`, `prompt` and `memory`. The `command` host reads a user-owned JSON file named by
`GA_HOST_ADAPTER` with `version: 1`, a `command` executable-and-arguments array, and
optional `inherit` environment variable names. It reads the prompt from stdin. Arena
sets `GA_HOST_OPERATION=policy` and expects a JSON move on stdout. Image review sets
`GA_HOST_OPERATION=review`, provides `GA_REVIEW_DIR`, `GA_REVIEW_PROMPT`,
`GA_REVIEW_SCHEMA`, and `GA_REVIEW_OUT`, and expects a JSON object on stdout or in
the output file. The oneshot driver sets `GA_HOST_OPERATION=kickoff` or `turn`
with `GA_HOST_PURPOSE`, `GA_HOST_SESSION`, and `GA_HOST_MODEL`. It expects one
JSON line `{"session":"…","message":"…"}` and reuses the session for later turns.
Resume with the same `GA_HOST_ADAPTER` file. The local arena executes trusted policy files as
subprocesses. Its process boundary keeps inputs separate and gives no filesystem isolation.

```sh
root=$(npx ga where)
market="$root/harness/agent-api/examples/market"
npx ga arena "$market" --split heldout --n 128 --policies informed,random
npx ga arena "$market" --scenario rival --n 64 --checkpoints idle
npx ga window "$market" --n 64 --rating 1000
npx ga evolve "$market" --reviser "$market/agents/reviser.mjs" --out .ga-tmp/market-evolution
PYTHONPATH="$root/harness/agent-api/python" python3 -B "$market/train_market.py"
```

Arena accepts explicit `--seeds 7,11,23` for fixed-seed replay. Solo rates use Wilson
95% intervals. Two-seat games swap seats on each seed and treat the paired seed as
one statistical unit. Draws score half in paired matches. The arena also evaluates leagues
with more than two seats and rotates policy positions. Use `--trace <file>` to save a host
trace whose initial snapshot and per-step states work with browser `restore`. `--split showcase
--ladder <file>` writes a browser ladder from a dedicated showcase split.

Evolution supports one or two seats. It supplies each reviser the incumbent and training
decisions, rewards and outcomes. JS revisers export `revise(context)` and return
`{language:"js"|"py",source}` or a prompt policy with `{language:"prompt",host,prompt,memory}`.
Each generation compares the proposal with the champion on the same seeds in a fresh
selection fold. A bounded
paired interval with a 95% familywise confidence budget must lie above zero before
promotion. Kept policies become future champions and previous champions enter the
league. The default selection split is declared `validation`, otherwise a disjoint fold
of `train`. Use `--selection-split validation|train` to make the choice explicit. The
output directory keeps proposed policies and `selection.jsonl`. Reserve fresh
`--selection-offset` values and a separate final held-out sample. Provider calls in
`ga arena` and `ga evolve` accept `--model-timeout <milliseconds>` (default 120000 per
attempt). The current provider adapter retries once on eligible failures.

The window command reports success and an interval per tested difficulty. Rival tasks
use seat-swapped matches against `--opponent` (informed by default). It serves fresh
seeds from difficulties with estimated success in [0.2, 0.8], and returns no tasks
when the measured policy has no difficulty in that band. Browser matchmaking applies
the same band to the expected score against bot rating anchors.
