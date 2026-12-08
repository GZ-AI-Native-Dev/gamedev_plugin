"""Run with the GA venv: `python -B -m unittest discover -s harness/agent-api/python -v`."""

import asyncio
import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

import gymnasium as gym
import numpy as np
from gymnasium.utils.env_checker import check_env
from pettingzoo.test import api_test, parallel_api_test

from ga_env import Env, GymEnv, aec_env, parallel_env, register_game
from ga_gymnasium import _schema_codec

ROOT = Path(__file__).resolve().parents[3]
MARKET = ROOT / "harness/cli/test/fixtures/env-market"


def seat_fixture(package, simultaneous):
    """Write a small two-seat package with changing legal IDs and unequal rewards."""
    game = package / "game"
    game.mkdir()
    shutil.copy(MARKET / "game/ga-kernel.js", game)
    integer = {"type": "integer", "minimum": 0, "maximum": 5}
    (package / "ga.json").write_text(json.dumps({
        "id": "seats-fixture", "version": "1", "env": {
            "version": 1, "capabilities": [{"id": "bid"}],
            "observationSpace": {"type": "object", "properties": {
                "score": integer,
                "note": {"type": "string"},
                "cards": {"type": "array", "maxItems": 3, "items": {"enum": ["A", "B"]}},
            }},
            "actionSpace": {
                "bid": {"params": {"type": "object", "properties": {"amount": integer}}},
                "pass": {},
            },
            "seats": {"mode": "simultaneous" if simultaneous else "turn", "ids": ["left", "right"]},
        },
    }))
    (game / "rules.js").write_text("""
window.GAME_RULES = {
  init: () => ({ score: { left: 0, right: 0 } }),
  actions: (s) => (s.turn % 2 ? [{ id: 'pass' }] : [{ id: 'bid' }]),
  apply() { throw new Error('expected env.apply'); },
  status: (s) => s.turn >= 4 ? 'won' : 'playing',
  progress: (s) => s.turn / 4,
  env: {
    observe: (s, seat) => ({ score: s.score[seat], note: '报价', cards: ['B'] }),
    apply(s, moves) {
      for (const [seat, action] of Object.entries(moves)) s.score[seat] = action.params?.amount ?? 2;
    },
    reward: (s, seat) => s.score[seat],
    verify: (s, seat) => ({ score: s.score[seat], success: true, outcome: 'won' }),
  },
};
""")


def limit_fixture(package, simultaneous, *, solo=False, limit=2):
    """Add a runner time limit and a seat that finishes before the game ends."""
    seat_fixture(package, simultaneous)
    metadata = package / "ga.json"
    declaration = json.loads(metadata.read_text())
    declaration["env"].update(version=2, maxSteps=limit)
    if solo:
        declaration["env"]["seats"]["ids"] = ["left"]
    metadata.write_text(json.dumps(declaration))
    if not solo:
        rules = package / "game/rules.js"
        rules.write_text(rules.read_text().replace(
            "    observe:", "    seatStatus: (s, seat) => seat === 'left' && s.turn > 0 ? 'lost' : window.GAME_RULES.status(s),\n"
            "    observe:",
        ).replace("success: true, outcome: 'won'", "success: seat === 'right', outcome: seat === 'left' ? 'lost' : 'won'"))


class GymnasiumTests(unittest.TestCase):
    def test_registration_checker_and_vector_batch(self):
        identifier = register_game(MARKET)
        with gym.make(identifier, package=MARKET, render_mode="ansi") as env:
            check_env(env.unwrapped)
            env.reset(seed=123)
            self.assertIn('"forecast"', env.unwrapped.observe(view="text"))
            self.assertEqual(env.render(), env.unwrapped.observe(view="text"))
        vector = gym.vector.SyncVectorEnv([lambda: GymEnv(MARKET), lambda: GymEnv(MARKET)])
        try:
            observation, info = vector.reset(seed=[100001, 100002],
                                             options={"split": "train", "difficulty": 3})
            self.assertTrue(vector.observation_space.contains(observation))
            self.assertEqual(info["action_mask"].shape, (2, 5))
            idx = vector.envs[0].action_ids.index("crate-half")
            obs, reward, done, truncated, info = vector.step(np.array([idx, idx]))
            self.assertTrue(vector.observation_space.contains(obs))
            self.assertEqual(reward.tolist(), [-30.0, -30.0])
            self.assertFalse(np.any(done | truncated))
        finally:
            vector.close()

    def test_client_and_gym_distinguish_cutoff_from_natural_terminal(self):
        for limit, terminal in [(2, False), (4, True)]:
            with self.subTest(limit=limit), tempfile.TemporaryDirectory() as tmp:
                package = Path(tmp)
                limit_fixture(package, False, solo=True, limit=limit)
                with Env(package, seat="left") as client, GymEnv(package) as gym_env:
                    client.reset(seed=17)
                    gym_env.reset(seed=17)
                    for i in range(limit):
                        move = {"id": "bid", "params": {"amount": 1}} if i % 2 == 0 else "pass"
                        _, reward, terminated, truncated, info = client.step(move)
                        picked = gym_env.action_space.sample()
                        picked["id"] = gym_env.action_ids.index(move if isinstance(move, str) else move["id"])
                        picked["params"]["bid"]["amount"] = 1
                        _, gym_reward, gym_terminated, gym_truncated, gym_info = gym_env.step(picked)
                        self.assertEqual((reward, terminated, truncated), (gym_reward, gym_terminated, gym_truncated))
                        self.assertEqual(info["reason"], gym_info["reason"])
                    self.assertEqual((terminated, truncated), (terminal, not terminal))
                    self.assertEqual(info["reason"], "game_over" if terminal else "step_limit")

    def test_schema_values_roundtrip(self):
        spec = {"type": "object", "required": ["cards", "children", "unicode", "amount", "choice"], "properties": {
            "cards": {"type": "array", "maxItems": 3, "items": {"enum": ["A", "B"]}},
            "children": {"type": "array", "items": {"type": "string"}},
            "unicode": {"type": "string"},
            "amount": {"type": "number", "minimum": -1},
            "choice": {"enum": [True, 1, None]},
            "optional": {"type": "integer"},
        }}
        codec = _schema_codec(spec)
        original = {"cards": ["B", "A"], "children": ["测试", "🔍"], "unicode": "市场" * 100,
                    "amount": 1.25, "choice": True}
        obs = codec.encode(original)
        self.assertTrue(codec.space.contains(obs))
        self.assertEqual(obs["cards"].tolist(), [2, 1, 0])
        self.assertEqual(codec.decode(obs), original)
        self.assertEqual(codec.decode(codec.encode({**original, "optional": -100}))["optional"], -100)

    def test_async_workers_use_independent_game_sessions(self):
        vector = gym.vector.AsyncVectorEnv([lambda: GymEnv(MARKET), lambda: GymEnv(MARKET)],
                                           shared_memory=False)
        try:
            obs, info = vector.reset(seed=[100001, 100002],
                                     options={"split": "train", "difficulty": 3})
            self.assertTrue(vector.observation_space.contains(obs))
            obs, rewards, _, _, _ = vector.step(np.array([0, 1]))
            self.assertTrue(vector.observation_space.contains(obs))
            self.assertEqual(rewards.tolist(), [-60.0, -30.0])
        finally:
            vector.close()


class PettingZooTests(unittest.TestCase):
    def test_turn_and_parallel_api(self):
        for simultaneous in (False, True):
            with self.subTest(simultaneous=simultaneous), tempfile.TemporaryDirectory() as tmp:
                package = Path(tmp)
                seat_fixture(package, simultaneous)
                env = aec_env(package)
                try:
                    api_test(env, num_cycles=16)
                finally:
                    env.close()
                if simultaneous:
                    env = parallel_env(package)
                    try:
                        parallel_api_test(env, num_cycles=16)
                    finally:
                        env.close()

    def test_parallel_unmasked_samples_follow_current_legal_actions(self):
        with tempfile.TemporaryDirectory() as tmp:
            package = Path(tmp)
            seat_fixture(package, simultaneous=True)
            env = parallel_env(package)
            try:
                _, infos = env.reset(seed=0)
                for name in ("bid", "pass", "bid", "pass"):
                    expected = env.action_ids.index(name)
                    actions = {}
                    for seat in env.agents:
                        np.testing.assert_array_equal(np.flatnonzero(infos[seat]["action_mask"]), [expected])
                        infos[seat]["action_mask"].fill(0)
                        space = env.action_space(seat)
                        space.seed(0)
                        samples = [space.sample() for _ in range(8)]
                        self.assertEqual({sample["id"] for sample in samples}, {expected})
                        actions[seat] = samples[0]
                    _, _, _, _, infos = env.step(actions)
                self.assertEqual(env.agents, [])
            finally:
                env.close()

    def test_pettingzoo_keeps_surviving_seat_until_cutoff(self):
        for simultaneous in (False, True):
            with self.subTest(simultaneous=simultaneous), tempfile.TemporaryDirectory() as tmp:
                package = Path(tmp)
                limit_fixture(package, simultaneous)
                env = parallel_env(package) if simultaneous else aec_env(package)
                try:
                    env.reset(seed=17)

                    def action(seat, action_id):
                        selected = env.action_space(seat).sample()
                        selected["id"] = env.action_ids.index(action_id)
                        selected["params"]["bid"]["amount"] = 1
                        return selected

                    if simultaneous:
                        _, rewards, ended, truncated, _ = env.step({
                            seat: action(seat, "bid") for seat in env.agents
                        })
                        self.assertEqual(rewards, {"left": 1, "right": 1})
                        self.assertEqual(ended, {"left": True, "right": False})
                        self.assertEqual(truncated, {"left": False, "right": False})
                        self.assertEqual(env.agents, ["right"])
                        _, _, ended, truncated, infos = env.step({"right": action("right", "pass")})
                        self.assertEqual(ended, {"right": False})
                        self.assertEqual(truncated, {"right": True})
                        self.assertEqual(infos["right"]["reason"], "step_limit")
                        self.assertEqual(env.agents, [])
                    else:
                        env.step(action("left", "bid"))
                        self.assertEqual(env.last()[2:4], (True, False))
                        env.step(None)
                        self.assertEqual(env.agent_selection, "right")
                        env.step(action("right", "pass"))
                        self.assertEqual(env.last()[2:4], (False, True))
                        self.assertEqual(env.last()[4]["reason"], "step_limit")
                finally:
                    env.close()

    def test_real_rival_mode_and_terminal_rewards_match(self):
        scratch = tempfile.TemporaryDirectory(prefix="ga-market-duo-")
        self.addCleanup(scratch.cleanup)
        duo = Path(scratch.name) / "env-market-duo"
        subprocess.run(["node", str(ROOT / "harness/cli/test/fixtures/materialize.mjs"),
                        "env-market-duo", str(duo)], cwd=ROOT, check=True)
        env = aec_env(duo)
        try:
            with Env(duo) as direct:
                options = {"split": "heldout", "scenario": "rival", "difficulty": 3}
                direct.reset(seed=400001, options=options)
                env.reset(seed=400001, options=options)
                self.assertCountEqual(env.agents, ["player", "rival"])
                while env.agents and not any(env.terminations.values()):
                    seat = env.agent_selection
                    _, _, _, _, info = env.last()
                    name = info["legal"][0]["id"]
                    result = direct.request("step", seat=seat, action=name)
                    env.step(env.action_ids.index(name))
                    self.assertEqual(env.rewards, result["rewards"])
                    self.assertEqual(env.infos[seat]["outcome"], result["outcomes"][seat])
                self.assertTrue(all(env.terminations.values()))
        finally:
            env.close()


class VerifiersTests(unittest.TestCase):
    def test_exact_rules_verdict_and_duplicate_tool_call(self):
        try:
            import verifiers.v1 as vf
        except ModuleNotFoundError as error:
            if error.name != "verifiers":
                raise
            self.skipTest("Grading adapter extra is unavailable")
        from ga_verifiers import GameDatasetConfig, GameTaskset, GameTools, export_dataset

        dataset = export_dataset(MARKET, split="train", scenario="solo", difficulty=0, seeds=[100012])
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / "tasks.json"
            file.write_text(json.dumps(dataset))
            task, = GameTaskset(GameDatasetConfig(dataset=file, package=MARKET))
            toolset = GameTools(vf.ToolsetConfig())
            asyncio.run(toolset.setup_task(task.data))
            try:
                with Env(MARKET) as direct:
                    direct.reset(seed=100012, options={"split": "train", "scenario": "solo", "difficulty": 0})
                    result = toolset.observe()
                    self.assertNotIn("100012", result["observation"])
                    trace = type("Trace", (), {"state": toolset.state})
                    self.assertEqual(asyncio.run(task.verified_success(trace)), 0.0)
                    total = 0.0
                    while not result["done"]:
                        legal = direct.legal()
                        action = next((item["id"] for item in legal if item["id"] == "crate-half"), "open")
                        _, reward, _, _, info = direct.step(action)
                        total += reward
                        turn = result["turn"]
                        result = toolset.act(turn, action)
                        self.assertEqual(toolset.act(turn, action), result)
                    self.assertEqual(result["verdict"]["success"], info["outcome"]["success"])
                    self.assertTrue(info["outcome"]["success"])
                    self.assertEqual(toolset.state.episode_return, total)
                    self.assertEqual(toolset.state.verifier_score, info["outcome"]["score"])
                    self.assertEqual(asyncio.run(task.verified_success(trace)), 1.0)
            finally:
                toolset.close()
