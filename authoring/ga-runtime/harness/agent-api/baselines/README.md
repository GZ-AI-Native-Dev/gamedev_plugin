# Arena baselines

The [RL standard](../docs/RL_STANDARD.md) includes the single-seat and multi-seat adapters,
masked PPO, rule-aware tool demonstrations, and the taskset exporter for external policy evaluation.

Record frozen policy versions and results in the [environment card](../../skills/ga-environment/templates/env-card.md).

| Policy | Entry point | Decision |
| --- | --- | --- |
| Legal random | `random-policy.py` | Sample an action ID uniformly from the legal mask, then sample its declared parameters. |
| Greedy immediate reward | `greedy.py` | Pick the legal candidate with the highest mean immediate reward measured on training transitions. |
| Tabular Q-learning | `q-learning.py` | Pick the legal candidate with the highest frozen estimate of discounted return. |
| LLM adapter | `llm.mjs` | Read a recorded transcript or explicitly opt in to a provider with a prompt and frozen memory. |

## Train and evaluate

From the repository root, with Python 3.10 or later and Node.js 20.10 or later:

```sh
market=harness/agent-api/examples/market
mkdir -p .ga-tmp
out=$(mktemp -d .ga-tmp/baseline-market.XXXXXX)
model="$out/model.json"
python3 -B harness/agent-api/baselines/train.py "$market" --out "$model" --n 768 \
  --features forecast:2,aged:2,fresh:3,price:3,day:7

GA_BASELINE_MODEL="$model" node harness/cli/ga.mjs arena "$market" --split heldout --n 64 \
  --policies harness/agent-api/baselines/random-policy.py,harness/agent-api/baselines/greedy.py,harness/agent-api/baselines/q-learning.py
```

The trainer uses distinct tasks from `train` and writes a new model file. Use
`--scenario rival` to train market self-play, `--difficulty` to choose a task band and
`--offset` to select a different part of the training sample. Each seat has a seeded policy.
Greedy estimates immediate reward. Q-learning discounts rewards across intervening turns
and bootstraps at the seat's next decision. Training explores and evaluation breaks ties randomly.
The learned policies require `ga.baselines.v2` checkpoints. Refit older `ga.baselines.v1`
checkpoints with `train.py` using a new output path because their action slots are ambiguous.

Use `--features` to name first-level numeric observation fields and bucket widths.
Without features, the table fits one state and estimates action values across the
training distribution. An unseen state or action falls back to the action's training-wide
estimate or zero if the action has never been seen. For structured moves the learned
policies consider low, midpoint and high schema-derived prototypes. They use required
object fields, short allowed arrays and minimum-length free-form strings. A game-specific policy
can search a larger or more expressive action space.

In one market run at difficulty 3, the trainer saw 20,473 decisions on 768 training
tasks. The same 64 held-out seeds gave these solo verifier success rates and Wilson
95% intervals. This example measures resource allocation in this fixture at this
difficulty.

| Frozen policy | Wins | Success | 95% interval |
| --- | ---: | ---: | ---: |
| Legal random | 2/64 | 3.1% | 0.9–10.7% |
| Greedy immediate reward | 0/64 | 0.0% | 0.0–5.7% |
| Tabular Q-learning | 41/64 | 64.1% | 51.8–74.7% |

## Objection PPO

From the repository root, train both cases into a fresh directory.

```sh
python3 -B harness/agent-api/baselines/objection_ppo.py --out .ga-tmp/objection-ppo
```

The command writes one policy, learning curve, and held-out report per case.
Reports include both original and
shuffled rulings, unscaled returns, and 95% Wilson win intervals.
Replay a frozen checkpoint through the regular arena using its matching case.

```sh
GA_OBJECTION_PPO_MODEL=.ga-tmp/objection-ppo/convenience-receipt-policy.json \
  node harness/cli/ga.mjs arena games/objection --split heldout --difficulty 1 \
  --scenario convenience-receipt --seeds 400001,400002 \
  --policies harness/agent-api/baselines/objection_ppo.py
```

[Algorithm, curriculum and seed protocol](../docs/RL_STANDARD.md#objection)

## Leagues and checkpoints

```sh
GA_BASELINE_MODEL="$model" node harness/cli/ga.mjs arena "$market" --split heldout --scenario rival --n 32 \
  --policies harness/agent-api/baselines/q-learning.py --checkpoints informed,harness/agent-api/baselines/greedy.py
```

Solo reports verifier success with Wilson intervals. Two seats use the existing
seat-swapped pairwise matches. From three seats up, a lineup includes at least one
matchup for each pair of entrants. The arena fills remaining seats in league order,
repeating entrants if the field is smaller than the roster. A lone entrant plays
independent copies of itself. Each lineup makes one full cyclic rotation per seed, so
every copy visits every seat. Each seat scores 1 for a verified win, 0.5 for a draw and
0 for a loss. A policy's scores across all its copies and rotations are averaged per
seed. The report gives mean seed-level scores and pointwise 95% Hoeffding intervals.
Cooperative games can award a win to several seats. Mixed seat counts are reported in
separate table entries with their own seed counts.

To league two versions of a trained policy, save separate model files and use a
distinct entry point for each. For example, put this `checkpoint.py` beside an
older `model.json` and pass its path to `--checkpoints`.

```python
import os
import sys
from pathlib import Path

sys.path.insert(0, "/path/to/game-anything/harness/agent-api/baselines")
from policy import run

os.environ["GA_BASELINE_MODEL"] = str(Path(__file__).with_name("model.json"))
run("qLearning")
```

Use local leagues with trusted packages and policies. The `informed` entry can select
code from the game's manifest, and policy subprocesses inherit the evaluator's local
filesystem permissions. Run community submissions in an isolated worker.

## LLM policy

For offline replay, use `--policies llm:path/to/config.json` with:

```json
{ "recordingFile": "recording.json" }
```

The response file contains a JSON array of `{"input":{"observation":{},"legal":[]},"move":"action-id"}`
entries. A recording must match the actual inputs in order. Each episode replays from its
first entry. Keep the recording seat-local. Raw host traces can include private snapshots
and other seats' decisions.

To run an installed provider, select `--policies llm+provider:path/to/config.json` with:

```json
{ "host": "codex", "promptFile": "prompt.txt", "memoryFile": "memory.txt" }
```

Paths are relative to the config file. The selector explicitly opts in to one
`codex exec` call per decision, or `claude -p` if the host is `claude`. The prompt sends the
frozen prompt and memory plus the current observation and legal mask. Game rules validate
the returned move. Use trusted local policy files, prompt and memory. For sealed evaluation,
run with the evaluator and private files isolated from provider and policy processes.

Run the offline integration tests with `python3 -m pytest harness/agent-api/python/test_baselines.py -q`.
