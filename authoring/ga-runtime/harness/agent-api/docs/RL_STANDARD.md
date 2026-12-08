# Game-Anything RL standard

A game has one rules build for people and agents. A task fixes the build, seed,
scenario and difficulty. The same actions at the same decision points must produce
the same outcome in browser play and in the headless runner. Keep reward computation
and the terminal verifier in the shared rules. The verifier records whether the
episode succeeded, its outcome and a score. Return is the sum of the rewards the
rules emit on the way to that verdict. [Game API](../../kits/schemas/game-api.md#headless-environment-for-agent-support-version-1)

## Run a game

Run the examples from the checkout with Python 3.12 and Node.js 20.10 or later.
The tabular baselines and SFT exporter support Python 3.10 or later.

```sh
uv venv --python 3.12 .ga-tmp/rl1/venv
uv pip install --python .ga-tmp/rl1/venv/bin/python -e 'harness/agent-api/python[multiagent,verifiers,train]'
```

The environment client is `ga-env`. It uses the checkout's rules runner when installed
editable. A wheel installation uses the `ga` executable on PATH or the trusted
checkout named by `GA_REPO_ROOT`. A dedicated JSON Lines command or loopback HTTP
session also works. For transport-level access use `ga_env.Env` or `VecEnv`.

```python
import gymnasium as gym
from gymnasium.utils.env_checker import check_env
from ga_env import GymEnv, register_game

package = "harness/agent-api/examples/market"
game_id = register_game(package)
with gym.make(game_id, package=package, render_mode="ansi") as env:
    check_env(env.unwrapped)
    obs, info = env.reset(seed=100001, options={"split": "train", "difficulty": 3})
    move = env.action_space.sample(mask=info["action_mask"])
    obs, reward, terminated, truncated, info = env.step(move)
    text = env.unwrapped.observe(view="text")

vector = gym.vector.SyncVectorEnv([lambda: GymEnv(package), lambda: GymEnv(package)])
try:
    obs, info = vector.reset(seed=[100001, 100002], options={"split": "train", "difficulty": 3})
finally:
    vector.close()
```

Register the local manifest once per client process. The adapter resolves the registered ID
before it forwards `package=` to the constructor. In subprocess vector workers, construct
`GymEnv(package)` in the factory. For variable-length observations use synchronous vector
workers or pass `shared_memory=False` to `AsyncVectorEnv`. The adapter sends an explicit
seed to the game unchanged. With no seed it draws from the environment’s seeded RNG in the
selected split. Put task defaults in the constructor's `defaults` for autoreset.

| Game API value | Client space and representation |
|---|---|
| Object | `Dict`. An optional property uses `(present, value)` with a neutral filler when absent. |
| Enum, boolean, or small bounded integer | `Discrete`. Enums are indices in declaration order. Bounded integers keep their declared minimum as the start. |
| Other integer or number | Scalar `Box` with the declared bounds where present. |
| Bounded array of categorical values | `MultiDiscrete`. Zero is padding. Item indices are shifted so real values start at one. |
| Other array | `Sequence`. The actual item count is preserved. |
| String | `Text` with a finite sampling budget. Observations preserve the complete string. |
| Action IDs | `Discrete` in sorted ID order. With parameters, use `Dict(id, params)`, with one static parameter slot per parameterized action. The selected slot is sent to the rules. |

`info["action_mask"]` is an `int8` vector with 1 for each legal ID. `info["legal"]` keeps the
wire descriptors and `info["outcome"]` holds the verifier result at termination.
Different IDs keep the same indices across resets, scenarios and changing masks.
Pass the mask to sample uniformly from the current legal IDs. Single-seat unmasked
sampling prefers currently legal IDs that were available at reset. All submitted
actions still go through the rules runner's legality check.
For actions with continuous or structured parameters choose a learner that models the
parameter slots. The PPO recipe below trains discrete IDs. Before processing text or
variable-length values in a model, choose an encoding with a fixed batch shape.

Use `ga_env.aec_env(package)` for turn order, including a conversion for simultaneous games.
Use `ga_env.parallel_env(package)` to supply all simultaneous moves together. Participating
seats are selected on reset and remain fixed for the episode. Read each seat's mask from its
info. AEC accumulates every rules reward between that agent's turns. Parallel returns the
whole round's rewards and observations together. The bundled market example has a two-seat scenario
when reset with `options={"split": "train", "difficulty": 3, "scenario": "rival"}` and a
seed in its train range.


### Episode limits and fixed clocks

The raw client, the single-seat and multi-seat adapters use the runner's per-seat
`terminated` and `truncated` flags. Preserve final observations and rewards
for both. A rules outcome ends a seat with a verifier result. An external step
or tick limit truncates a seat and leaves its outcome null. Track cutoffs
separately in learning metrics and reset any finished worker before acting again.
In a multi-seat game, a seat can finish while the others continue. The multi-seat adapter
removes finished seats according to its AEC or Parallel protocol.

A v2 clock uses the manifest's `tickHz` and integer simulation ticks. Raw clients can
supply `tick` and `advanceTicks` on turn and joint steps. The single-seat and multi-seat adapters
use the next tick for each decision. The snapshot retains the clock position for
continuation. Include the reset descriptor and complete step envelopes when sharing
a replay. [Game API](../../kits/schemas/game-api.md#browser-replay-and-environment-v2)

## Compare policies

Use the [Python random policy](../baselines/random-policy.py) as a starting point.
It reads JSON Lines from stdin and writes `null` on reset or a legal action on act.
[Training and arena examples](../baselines/README.md#train-and-evaluate)

Freeze the games, task ranges, policies, decision budgets and comparison before collecting
final results. Give all policies the same seed order, scenario, difficulty, observation
and legal actions. Use legal random and a policy that knows the game rules and plays from
public information.

| Split | What belongs there |
|---|---|
| `train` | Learning, demonstration rollouts and curriculum experiments. |
| `validation` or a disjoint train fold | Choose features, prompts, hyperparameters and checkpoints. Use fresh selection folds for `ga evolve`. |
| `heldout` | Frozen evaluation on fresh seeds from the same task distribution. Seal the final seeds when comparing contestants. |
| `unseen` | A different case, map family or rule combination the policy never saw during training or selection. Reserve a disjoint seed range as well. Merely reshuffling a familiar case tests the held-out seed condition. If the game lacks another task family, record unseen-task evaluation as unmeasured. |
| `showcase` | Public examples and browser ladder replays. |

Use `ga window` on train or a selection fold to measure the difficulty of each tier for a
named policy. A tier falls within the learning window at 20–80% success, inclusive. The
window picks the tier nearest 40% and serves fresh cases from it. Report easier tiers above
80% and harder tiers below 20% for that policy. A result is specific to its scenario and, in
a two-seat game, its opponent. Record an empty window when none of the tiers fits. A
difficulty band is a run condition and can move as a policy improves.

Report these measurements.

- **Verified success and return.** Report successes / episodes, success rate, mean sum of
  unscaled rules rewards and a 95% Wilson interval for independently sampled solo episodes.
  Compare policies on matched seeds. For rival matches swap seats per seed, score a win
  as 1, draw as ½ and loss as 0, and report a paired interval with the seed as the unit.
  In larger leagues, rotate positions and retain seed-level intervals. A raw multi-seat
  success rate can still be reported descriptively.
- **Knowledge-ablation gap.** On matched tasks record the informed-minus-random gap
  with normal rules and again under a predeclared ablation of the domain rule being
  tested. Use the same metric in both arms. Report both gaps, their difference and the
  evidence for exactly what changed. Keep ablation outcomes separate from the primary
  rules build's scores.
- **Human ladder.** Compare verified human and agent outcomes on the same game build,
  tasks, difficulty and scoring. State whether people played an agent replay, a live
  opponent or solo. Record participant count, number of attempts, and summaries for
  first attempts and practice separately. Bot rating anchors and projected match
  probabilities from `ga window --rating` can help choose opponents.

Use the [run card](RUN_CARD.md) to record reproducibility and metrics. For a learned
policy also record model, weights and dataset digests, host versions, checkpoint step
and policy seeds. Keep held-out or unseen raw results and seeds with the evaluator.

```sh
market=harness/agent-api/examples/market
node harness/cli/ga.mjs window "$market" --split train --policy informed --scenario solo --n 64
node harness/cli/lib/runcard.mjs "$market" --private --split heldout --scenario solo \
  --difficulty 3 --n 128 --window-policy informed --window-n 64 \
  --out .ga-tmp/rl1/market-benchmark
```

To attach external measurements, pass `--evidence <json>` to the private card.
Set `gameDigest`, `baseline`, `candidate`, and `tasks` to the card's build, policy IDs
and ordered arena task descriptors. Optional `knowledgeAblation` fields are `metric`,
`normalGap`, `randomizedGap` and `evidence`. Optional `humanLadder` fields are `metric`,
`participants`, `humanScore`, `agentScore` and `evidence`. Point `evidence` to the
underlying measurement. Supplied evidence is identified as such. With no matching
measurements the card records `not-measured`.

## Train PPO on the structured view

Use [the single-file PPO trainer](../baselines/ppo.py) on a solo game with discrete action
IDs. It trains a masked categorical actor and a value head with generalized advantage
estimation, clipped PPO updates and a separate evaluation worker. Inputs use the public
structured observation. Text fields use deterministic hashed features and variable-length
lists use pooled item features. The fixed evaluation seeds and checkpoint schedule are
diagnostic and predeclared. Keep a fresh sealed sample for a release claim.

```sh
market=harness/agent-api/examples/market
seeds=$(node --input-type=module - <<'JS'
import { loadEnv } from './harness/cli/lib/env.mjs';
import { sampleTasks } from './harness/cli/lib/arena.mjs';
const env = await loadEnv('harness/agent-api/examples/market');
try {
  console.log(sampleTasks(env, { split: 'heldout', n: 128, difficulty: 3, scenario: 'solo' })
    .map(({ seed }) => seed).join(','));
} finally { env.close(); }
JS
)
node harness/cli/lib/runcard.mjs "$market" --private --split heldout --difficulty 3 \
  --scenario solo --seeds "$seeds" --out .ga-tmp/rl1/replay-baselines
.ga-tmp/rl1/venv/bin/python -B harness/agent-api/baselines/ppo.py "$market" --scenario solo \
  --difficulty 3 --steps 65536 --checkpoints 4096,16384,32768 --reward-scale 0.05 \
  --heldout-seeds "$seeds" --out .ga-tmp/rl1/replay-ppo
```

The trainer writes a run description, checkpoint weights and `curve.jsonl` with per-seed
results. Reward scaling affects optimization. Evaluation reports the original reward.
Record the decision budget from the game manifest and treat an over-budget episode as
incomplete. The ga-env package implements the simulator API for other learners too.

### Objection!

Use a fresh output directory to reproduce both case-specific PPO runs and evaluations.

```sh
python3 -B harness/agent-api/baselines/objection_ppo.py --out .ga-tmp/objection-ppo
```

Each run starts with 4,608 sampled rulings at difficulty 0 (practice), mixes
practice and difficulty 1 (standard) 50/50 at episode reset through ruling
18,432, then trains on standard through ruling 147,456. Each update collects
32 rulings from each of 24 logical lanes, using the Python environment client
to resume each lane. All stages share the same parameters and sample trial
orders from the declared train split.

The actor and critic use one parameter row per public case ID, act, and fully
revealed English question. A fixed controller uses the legal idle action
until the decision phase, then limits sampling to pass and the available
objection grounds. Each ruling supplies an immediate target of raw reward
divided by five. Four gradient passes per batch optimize the clipped PPO
objective (ratio 0.8–1.2) against a running value baseline. Held-out replay
uses the highest-scoring legal ruling and records raw environment returns.
Advanced replay uses timed waits to hear the question and then rules
immediately.

The output includes frozen policies, learning curves on showcase seeds
700001–700032, and per-episode measurements on held-out seeds 400001–400128.
The comparison includes legal random, random with PPO's timing controller,
and the shipped rule-aware policy. The evaluator replays those same policies
with ruling labels shuffled by seed within each act, keeping the tutorials
and fixed Museum exhibit ending intact. Both seed splits draw on the same
authored testimony. The learned mapping measures recall across new docket
orders. Transfer to new testimony and learned objection timing require
separate evaluations.

[Replay a frozen PPO checkpoint](../baselines/README.md#objection-ppo)

## Browser-backed environments

Use the [browser task reset](RL_LAUNCH_CARDS.md) to replay the same task as the
headless runner. For an existing standalone HTML5 export, see [ga wrap](WRAP.md).

## Train a text and tool policy

1. Generate successful demonstrations from a frozen rule-aware policy using only public
   views. Export `messages` and `tools` with the human-readable observation, legal moves and
   actual tool results. The exporter uses train tasks and omits task seeds, snapshots and
   answer keys from the model data. Keep a disjoint validation sample. For supervised
   fine-tuning, apply loss to assistant tool choices, with the tool results as context.
   Keep whole tool-call/result pairs when setting a context limit.
2. Export a training taskset for the policy evaluator and a separate sealed evaluation taskset.
   Each task starts a fresh solo session on the evaluator. `ga_observe` reads the public
   view and `ga_act` commits one legal move with the displayed turn token. It returns the
   next view and the rules reward. The task reward is 1 on verifier success and 0 otherwise.
   Rules score and episode return are separate metrics.
3. Warm start from the SFT checkpoint and run multi-turn GRPO. Group 8 candidate rollouts
   on the same descriptor, with independent sampling but the same game seed. Normalize
   advantages within each group. Keep tool and user tokens out of the policy loss.
   Mix train difficulty bands where success varies. Log all-pass and all-fail groups,
   invalid calls and timeouts. Freeze a candidate on validation before evaluating held-out
   seeds, unseen tasks and the ablation. 

```sh
market=harness/agent-api/examples/market
mkdir -p .ga-tmp/rl1/sft-data
python3 -B harness/agent-api/baselines/sft-rollouts.py "$market" --scenario solo --difficulty 3 --n 32 \
  --out .ga-tmp/rl1/sft-data/train.jsonl
.ga-tmp/rl1/venv/bin/python -B -m ga_verifiers "$market" --split train --scenario solo \
  --difficulty 3 --n 64 --out .ga-tmp/rl1/grpo-train.json
.ga-tmp/rl1/venv/bin/python -B -m ga_verifiers "$market" --split heldout --scenario solo \
  --difficulty 3 --n 32 --out .ga-tmp/rl1/grpo-heldout.json
```

Install the taskset adapter package on the trainer. Give SFT a separate local
dataset directory containing `train.jsonl` through `[[data.source]]`. Point the GRPO data
source to the exported dataset and the matching package on that evaluator. A starting
configuration for each stage follows. Set the deployment, sampling and context budget for the
chosen checkpoint. The two live trainer stages require the corresponding GPU environment.

```toml
mode = "sft"
max_steps = 100

[model]
name = "Qwen/Qwen3-0.6B"

[renderer]
name = "qwen3"
enable_thinking = false

[data]
seq_len = 16384
batch_size = 8

[[data.source]]
name = "ga-market-demonstrations"
dataset = "/absolute/path/to/sft-data"

[ckpt]
```

```toml
mode = "rl"
max_steps = 100
seq_len = 16384

[orchestrator]
batch_size = 32

[orchestrator.train]
group_size = 8

[orchestrator.train.algo]
type = "grpo"

[[orchestrator.train.source]]
name = "ga-market"
env.taskset.id = "ga-verifiers"
env.taskset.dataset = "/absolute/path/to/grpo-train.json"
env.taskset.package = "/absolute/path/to/harness/agent-api/examples/market"
env.agent.harness.id = "null"
env.agent.runtime.type = "subprocess"
env.agent.max_turns = 80

[orchestrator.renderer]
name = "qwen3"
enable_thinking = false

[ckpt]
```

On the Prime RL host, run `uv run sft @ ga-sft.toml` and then
`uv run rl @ ga-grpo.toml --model.name /absolute/path/to/sft/checkpoints/step_N`.
Use a model renderer that supports tool calling. For one local provider evaluation
on a held-out market task through the existing arena host, run the following.
It invokes the selected host once per game decision. Replace `codex` with `claude` to use that host.

```sh
node harness/cli/ga.mjs arena harness/agent-api/examples/market --split heldout --scenario solo \
  --difficulty 3 --seeds 400001 --policies codex --model-timeout 30000
```
