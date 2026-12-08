# Agent run card / 智能体运行卡

Run the bundled example from a workspace with Game-Anything installed.

```sh
npx ga runcard
```

Open `.ga-tmp/run-card/index.html` in a browser. Use **简体中文** or **English** at the top.
The same directory contains `run-card.json`. Use `--out <new-directory>` to save another card.

在已安装 Game-Anything 的工作区运行上面的命令。用浏览器打开 `.ga-tmp/run-card/index.html`，
可以切换中英文。同一目录下还有 `run-card.json`。重跑时，可用 `--out` 指定一个新的输出目录。

## What the demo measures / 示例测什么

In Corner Bakery, each ticket lists the workstations needed, in order. Every move spends
shift time. The baseline picks a legal action at random, including waiting. The candidate
reads the visible ticket and picks the next station. The same rules finish both runs and
check whether enough orders were filled. Both policies finish a shift at difficulty 2 in the
`solo` scenario, on the same 32 deterministic showcase seeds. The generator records the actual
successes and intervals in the card.

在《街角面包店》，订单列出要依次使用的工位，每个动作都会消耗时间。基准策略随机选择可用动作，
也可能等待。候选策略查看当前订单，选择下一道工序的工位。同一套规则判定订单完成量是否达标。
两种策略用同一组 32 个公开种子，在难度 2 的单人场景中分别跑完整个班次。运行卡记录实测结果和区间。

The card's **Run it again** command calls `ga arena` with the exact seeds in order, both
policies, difficulty and scenario. Run it from the workspace that generated the card with the
same rules and policy sources. To play the browser version, run
`npx ga serve "$(npx ga where)/harness/kits/genre-templates/room-management"` and open the printed URL. Browser seed resets use the template's ordinary opening. Arena
`showcase` tasks also apply the task generator's setup.

The fixed public sample measures the difference between these policies. Evaluate generalization
on fresh held-out tasks, compare successive checkpoints to measure training, and record repeated
human play to measure human improvement. Keep those claims and evidence with their own runs.

## Use a different package

Start with a package that declares `env.capabilities`, a public `showcase` split, and a terminal
verifier. The generator uses the first declared capability and scenario and the package's default
difficulty unless specified. Options allow two trusted local policies, a sample size or ordered
seed list, and the difficulty, scenario and capability.

For localized title, capability copy, success label and policy descriptions, set
`ga.json.runCard.copy.<locale>` with `title`, `description`, `success` and a
`policies` map keyed by policy ID. When available, the title also comes from the game's
locale table. The run uses the seats declared by the environment and rejects a set of
tasks that mixes seat counts. For three or more seats, the card reports arena rotation scores
and seed-level intervals.

```sh
npx ga runcard "$(npx ga where)/harness/agent-api/examples/market" \
  --policies random,informed --scenario solo --difficulty 3 --n 32 --out .ga-tmp/market-card
```

Use `--help` for all options. `--policies` accepts `random`, `idle`, `informed`, or a local
.mjs or .py file path relative to the working directory. Arena resolves the manifest's `informed`
policy relative to the package. A card covers one difficulty and scenario with a constant seat
count. The page labels are bilingual.

## Read the JSON

`ga.run-card.v1` combines the `ga env` `describe` reply with the arena evaluator's completed
results. The compact `ga arena` terminal output omits episode details used to compute the paired
solo comparison. In code, pass the `describe` result and the full result from `runArena` to
`buildRunCard`. Keep raw episodes or traces with the evaluator. The public card exports only
identity, public seed descriptors and aggregate results.

| Field | Meaning |
| --- | --- |
| `game`, `capability` | Package ID, title, version, rules/kernel/declaration digest, and declared capability and evaluation split. |
| `policies` | Baseline and candidate names plus SHA-256 of each policy entry file. For built-ins, this hashes the arena implementation file. Keep policy imports and data with the source revision. |
| `sample` | Public split, scenario, difficulty, seeds in run order, number of distinct seeds, completed episodes and seats. |
| `result` | For solo play, verifier success counts and rates with 95% Wilson intervals. For the comparison, candidate minus baseline in fractional units and a 95% paired Hoeffding interval from the arena helper. For two seats, each seed averages both assignments. For three or more, results list each policy’s arena rotation score and seed-level interval. Seats score 1 for a win, ½ for a draw and 0 for a loss. |
| `reproduce`, `notCovered` | Exact arena command, Node version and claims this public sample leaves open. |

The unit for the comparison is one seed, even when it yields two episodes. The quoted intervals
use the arena estimators and their sampling assumptions. Treat them as descriptive for a fixed
public sample. Win rate alone cannot validate the simulation's domain accuracy or player experience.
