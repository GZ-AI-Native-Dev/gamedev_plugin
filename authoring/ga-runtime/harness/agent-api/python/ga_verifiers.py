"""Export GA task descriptors as a v1 taskset for the grading adapter."""

import argparse
import atexit
import json
import os
import random
from pathlib import Path
from typing import Any

import verifiers.v1 as vf

from ga_env import Env

__all__ = ["GameTaskset"]

SYSTEM = (
    "Play the game through the GA tools. Start with ga_observe. Take one decision at a time "
    "by calling ga_act with the current turn, a legal action ID, and its parameters if required. "
    "Read the tool result before taking the next decision. Continue until finished."
)


class GameData(vf.TaskData):
    package: Path
    digest: str
    descriptor: dict[str, Any]
    max_steps: int


class GameState(vf.State):
    success: bool = False
    verifier_score: float = 0.0
    episode_return: float = 0.0
    terminal: bool = False


class GameTools(vf.Toolset[vf.ToolsetConfig, GameState]):
    TOOL_PREFIX = "ga"

    async def setup_task(self, task: GameData):
        client = Env(task.package)
        try:
            if client.description["digest"] != task.digest:
                raise ValueError("Game rules changed after the task dataset was exported")
            view = client.request("reset", **task.descriptor)
            seats = client.request("seats")
            if len(seats) != 1 or client.description.get("seats", {}).get("mode") == "simultaneous":
                raise ValueError("The grading taskset requires a turn-mode solo scenario")
        except Exception:
            client.close()
            raise
        client.seat = seats[0]
        self.client = client
        self.max_steps = task.max_steps
        self.turn = 0
        self.total_return = 0.0
        self.done = not view["active"]
        self.verdict = client.request("verify", seat=client.seat) if self.done else None
        self.last_input = None
        self.last_output = None
        atexit.register(self.close)

    def close(self):
        atexit.unregister(self.close)
        self.client.close()

    @vf.tool
    def observe(self) -> dict:
        """Read the current public observation, turn token and legal action schema."""
        if self.done:
            # A game may furnish a terminal verdict at reset, without any moves.
            self._record()
        return self._public()

    def _public(self):
        return {
            "turn": self.turn, "done": self.done,
            "observation": self.client.observe(view="text"), "tools": [] if self.done else self.client.tools(),
            **({"verdict": {key: self.verdict[key] for key in ("success", "outcome", "score")}}
               if self.verdict is not None else {}),
        }

    def _record(self):
        self.state.terminal = self.verdict is not None
        self.state.success = bool(self.verdict and self.verdict["success"])
        self.state.verifier_score = float(self.verdict["score"]) if self.verdict else 0.0
        self.state.episode_return = self.total_return

    @vf.tool
    def act(self, turn: int, id: str, params: Any = None) -> dict:
        """Apply one move at the displayed turn. Supply params only when the action needs them."""
        move = {"id": id}
        if params is not None or "params" in self.client.action_space.get(id, {}):
            move["params"] = params
        request = (turn, json.dumps(move, sort_keys=True, allow_nan=False))
        # These synchronous calls run on the tool server's event loop. Duplicate
        # delivery of a committed move returns its cached result without advancing.
        if request == self.last_input:
            if self.done:
                self._record()
            if self.last_output is None:
                self.last_output = {**self._public(), "reward": self.last_reward}
            return self.last_output
        if turn != self.turn or self.done:
            raise ValueError("Read ga_observe and use the current turn of an unfinished game")
        result = self.client.request("step", seat=self.client.seat, action=move)
        reward = result["rewards"][self.client.seat]
        self.total_return += reward
        self.turn += 1
        self.done = result["terminated"] or result.get("truncated", False) or self.turn >= self.max_steps
        self.verdict = result["outcomes"][self.client.seat]
        self.last_input = request
        self.last_reward = reward
        self.last_output = None
        self.last_output = {**self._public(), "reward": reward}
        if self.done:
            self._record()
        return self.last_output


class GameTask(vf.Task[GameData, GameState]):
    @classmethod
    def toolsets(cls, config: vf.TaskConfig) -> list[vf.Toolset]:
        return [GameTools(vf.ToolsetConfig())]

    @vf.reward
    async def verified_success(self, trace: vf.Trace) -> float:
        return float(trace.state.terminal and trace.state.success)

    @vf.metric
    async def verifier_score(self, trace: vf.Trace) -> float:
        return trace.state.verifier_score

    @vf.metric
    async def episode_return(self, trace: vf.Trace) -> float:
        return trace.state.episode_return


class GameDatasetConfig(vf.TasksetConfig):
    dataset: Path | None = None
    package: Path | None = None


class GameTaskset(vf.Taskset[GameTask, GameDatasetConfig]):
    def load(self):
        if self.config.dataset is None or self.config.package is None:
            raise ValueError("Set the GA taskset's dataset and package paths")
        dataset = json.loads(self.config.dataset.read_text(encoding="utf-8"))
        if dataset["format"] != "ga.verifiers.tasks.v1":
            raise ValueError("Invalid Game-Anything grading dataset format")
        package = self.config.package.resolve()
        with Env(package) as client:
            if client.description["digest"] != dataset["game"]["digest"]:
                raise ValueError("Game rules changed after the task dataset was exported")
        for row in dataset["tasks"]:
            yield GameTask(GameData(
                id=row["id"], prompt=dataset["prompt"], system_prompt=SYSTEM, package=package,
                digest=dataset["game"]["digest"], descriptor=row["descriptor"], max_steps=dataset["maxSteps"],
            ), self.config.task)


def export_dataset(package, *, split, difficulty=None, scenario=None, seeds=None, n=32, sample_seed=349129,
                   prompt=None):
    """Build an evaluator-local seed dataset for one fixed band of solo tasks."""
    with Env(package) as client:
        description = client.description
        if not description.get("observationSpace") or not description.get("actionSpace"):
            raise ValueError("The grading adapter requires a declared public observation and actions")
        if description.get("seats", {}).get("mode") == "simultaneous":
            raise ValueError("The grading adapter requires a turn-mode solo scenario")
        declaration = description.get("tasks", {})
        bounds = declaration.get("splits", {}).get(split)
        if bounds is None:
            raise ValueError(f"Game does not declare split {split!r}")
        difficulty = declaration["defaultDifficulty"] if difficulty is None else difficulty
        if difficulty not in declaration["difficulties"]:
            raise ValueError(f"Game does not declare difficulty {difficulty!r}")
        if scenario is not None and scenario not in declaration.get("scenarios", []):
            raise ValueError(f"Game does not declare scenario {scenario!r}")
        available = range(bounds["from"], bounds["to"] + 1)
        seeds = random.Random(sample_seed).sample(available, n) if seeds is None else list(seeds)
        if not seeds or len(set(seeds)) != len(seeds) or any(seed not in available for seed in seeds):
            raise ValueError(f"Supply distinct seeds in split {split!r}")
        tasks = []
        for index, seed in enumerate(seeds):
            descriptor = {"seed": seed, "split": split, "difficulty": difficulty}
            if scenario is not None:
                descriptor["scenario"] = scenario
            client.request("reset", **descriptor)
            if len(client.request("seats")) != 1:
                raise ValueError("All exported tasks must have exactly one participating seat")
            tasks.append({"id": f"{description['id']}-{split}-{index + 1}", "descriptor": descriptor})
    manifest = json.loads((Path(package) / "ga.json").read_text(encoding="utf-8"))
    capability = description["capabilities"][0]["description"]
    return {
        "format": "ga.verifiers.tasks.v1",
        "game": {"id": description["id"], "version": manifest["version"], "digest": description["digest"]},
        "prompt": prompt if prompt is not None else f"Play {manifest.get('title', description['id'])}. {capability}",
        "maxSteps": manifest.get("playtest", {}).get("maxSteps", 600),
        "tasks": tasks,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("package", type=Path)
    parser.add_argument("--split", required=True)
    parser.add_argument("--difficulty", type=int)
    parser.add_argument("--scenario")
    count = parser.add_mutually_exclusive_group()
    count.add_argument("--seeds", type=lambda text: [int(x) for x in text.split(",")])
    count.add_argument("--n", type=int, default=32)
    parser.add_argument("--sample-seed", type=int, default=349129)
    parser.add_argument("--prompt")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    dataset = export_dataset(args.package, split=args.split, difficulty=args.difficulty, scenario=args.scenario,
                             seeds=args.seeds, n=args.n, sample_seed=args.sample_seed, prompt=args.prompt)
    with args.out.open("x", encoding="utf-8") as output:
        json.dump(dataset, output, indent=2, ensure_ascii=False)
        output.write("\n")
    print(f"{len(dataset['tasks'])} tasks -> {args.out}")


if __name__ == "__main__":
    if "VF_CONFIG" in os.environ:
        GameTools.run()
    else:
        main()
