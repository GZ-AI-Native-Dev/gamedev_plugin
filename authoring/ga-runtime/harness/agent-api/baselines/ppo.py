"""Train masked PPO on a GA solo environment with a fixed-shape structured view."""

import argparse
import hashlib
import json
import math
import random
import re
import sys
from contextlib import suppress
from importlib.metadata import version
from pathlib import Path

import gymnasium as gym
import numpy as np
import torch
from gymnasium.vector import AutoresetMode, SyncVectorEnv
from torch import nn
from torch.distributions import Categorical

from ga_env import Env, GymEnv


class ReplayOnTimeout:
    """Reconnect once and replay committed moves on the same task after a timeout."""

    def __init__(self, client, package):
        self.client = client
        self.package = package
        self.reset_params = None
        self.moves = []

    def __getattr__(self, name):
        return getattr(self.client, name)

    @property
    def seat(self):
        return self.client.seat

    @seat.setter
    def seat(self, value):
        self.client.seat = value

    def request(self, operation, **params):
        try:
            result = self.client.request(operation, **params)
        except ValueError as error:
            if operation not in {"reset", "step"} or not any(
                message in str(error) for message in (
                    "Environment operation timed out",
                    "Environment worker exceeded its time or memory budget",
                )
            ):
                raise
            seat, description = self.seat, self.client.description
            with suppress(ValueError, RuntimeError):
                self.client.close()
            self.client = Env(self.package, seat=seat)
            if self.client.description != description:
                raise RuntimeError("Environment changed during a timed-out episode") from error
            if operation == "step":
                if self.reset_params is None:
                    raise RuntimeError("Missing reset for the timed-out episode") from error
                self.client.request("reset", **self.reset_params)
                for move in self.moves:
                    self.client.request("step", **move)
            replayed = len(self.moves) if operation == "step" else 0
            print(f"Replayed {replayed} moves after a sandbox timeout", file=sys.stderr, flush=True)
            result = self.client.request(operation, **params)
        if operation == "reset":
            self.reset_params = params
            self.moves.clear()
        elif operation == "step":
            self.moves.append(params)
        return result


def feature_size(space):
    if space.is_np_flattenable:
        return gym.spaces.flatdim(space)
    if isinstance(space, gym.spaces.Text):
        return 128
    if isinstance(space, gym.spaces.Sequence):
        return 1 + feature_size(space.feature_space)
    children = space.spaces.values() if isinstance(space, gym.spaces.Dict) else space.spaces
    return sum(feature_size(child) for child in children)


def encode(space, observation, text_scale=1.0):
    if not space.is_np_flattenable:
        if isinstance(space, gym.spaces.Text):
            features = np.zeros(feature_size(space), dtype=np.float32)
            for token in re.findall(r"\w+|[^\w\s]", observation.casefold()):
                bucket, sign = hashlib.blake2s(token.encode(), digest_size=2).digest()
                features[bucket % len(features)] += 1 if sign % 2 else -1
            return text_scale * features / max(1.0, np.linalg.norm(features))
        if isinstance(space, gym.spaces.Sequence):
            items = [encode(space.feature_space, item, text_scale) for item in observation]
            pooled = np.mean(items, axis=0) if items else np.zeros(feature_size(space.feature_space), dtype=np.float32)
            return np.concatenate((np.array([np.log1p(len(items))], dtype=np.float32), pooled))
        pairs = ((child, observation[key]) for key, child in space.spaces.items()) \
            if isinstance(space, gym.spaces.Dict) else zip(space.spaces, observation)
        return np.concatenate([encode(child, value, text_scale) for child, value in pairs])
    # Keep unbounded counters such as cash and sales from dominating small features.
    values = np.asarray(gym.spaces.flatten(space, observation), dtype=np.float32)
    return np.sign(values) * np.log1p(np.abs(values))


class ActorCritic(nn.Module):
    def __init__(self, features, actions):
        super().__init__()
        self.body = nn.Sequential(nn.Linear(features, 64), nn.Tanh(), nn.Linear(64, 64), nn.Tanh())
        self.actor = nn.Linear(64, actions)
        self.critic = nn.Linear(64, 1)
        for layer in (self.body[0], self.body[2], self.actor, self.critic):
            gain = 0.01 if layer is self.actor else 1.0 if layer is self.critic else 2**0.5
            nn.init.orthogonal_(layer.weight, gain)
            nn.init.zeros_(layer.bias)

    def forward(self, observations, masks):
        hidden = self.body(observations)
        logits = self.actor(hidden).masked_fill(~masks, torch.finfo(hidden.dtype).min)
        return Categorical(logits=logits), self.critic(hidden).squeeze(-1)


def wilson(successes, count):
    p = successes / count
    z = 1.959963984540054
    w = z**2 / count
    center = (p + w / 2) / (1 + w)
    radius = z * (p * (1 - p) / count + w / (4 * count))**0.5 / (1 + w)
    return [0 if not successes else center - radius, 1 if successes == count else center + radius]


@torch.inference_mode()
def evaluate(model, env, seeds, options, max_steps, text_scale=1.0):
    episodes = []
    for seed in seeds:
        obs, info = env.reset(seed=seed, options=options)
        total_return = 0.0
        for _ in range(max_steps):
            features = encode(env.observation_space, obs, text_scale)
            policy, _ = model(torch.from_numpy(features), torch.from_numpy(info["action_mask"] > 0))
            obs, reward, terminated, truncated, info = env.step(int(policy.logits.argmax()))
            total_return += reward
            if terminated or truncated:
                if not terminated or info["outcome"] is None:
                    raise RuntimeError(f"Missing terminal verdict on seed {seed}")
                episodes.append({"seed": seed, "return": total_return, **info["outcome"]})
                break
        else:
            raise RuntimeError(f"Evaluation exceeded the episode budget on seed {seed}")
    n = len(episodes)
    wins = sum(episode["success"] for episode in episodes)
    return {"n": n, "successes": wins, "success": wins / n, "wilson95": wilson(wins, n),
            "meanReturn": sum(episode["return"] for episode in episodes) / n, "episodes": episodes}


def train(args, vector, model, optimizer, on_checkpoint):
    space, workers = vector.single_observation_space, vector.num_envs
    spec = vector.envs[0].description["tasks"]["splits"]["train"]
    seeds = random.Random(args.seed).sample(range(spec["from"], spec["to"] + 1), workers)
    observation, info = vector.reset(seed=seeds)
    elapsed = np.zeros(workers, dtype=np.int64)
    stride = workers * args.rollout
    gamma, gae_lambda = args.discount, 0.95

    def batch(observations):
        return torch.from_numpy(np.stack([encode(space, obs, args.text_scale) for obs in gym.vector.utils.iterate(
            vector.observation_space, observations)]))

    for step in range(stride, args.steps + 1, stride):
        states, masks, actions, logs, values, rewards, final = ([] for _ in range(7))
        for _ in range(args.rollout):
            state, mask = batch(observation), torch.from_numpy(info["action_mask"] > 0)
            with torch.no_grad():
                policy, value = model(state, mask)
                action = policy.sample()
            observation, reward, terminated, truncated, info = vector.step(action.numpy())
            elapsed += 1
            if truncated.any() or ((elapsed >= args.max_steps) & ~terminated).any():
                raise RuntimeError("Training episode exceeded the declared budget")
            elapsed[terminated] = 0
            states.append(state)
            masks.append(mask)
            actions.append(action)
            logs.append(policy.log_prob(action))
            values.append(value)
            rewards.append(torch.from_numpy(reward * args.reward_scale).float())
            final.append(torch.from_numpy(terminated))

        with torch.no_grad():
            _, next_value = model(batch(observation), torch.from_numpy(info["action_mask"] > 0))
            advantage, carry = [], torch.zeros(workers)
            for value, reward, ended in zip(reversed(values), reversed(rewards), reversed(final)):
                alive = ~ended
                carry = reward + gamma * next_value * alive - value + gamma * gae_lambda * alive * carry
                advantage.append(carry)
                next_value = value
            advantages = torch.cat(advantage[::-1])
            targets = advantages + torch.cat(values)
        states, masks, actions, logs = map(torch.cat, (states, masks, actions, logs))
        advantages = (advantages - advantages.mean()) / (advantages.std(unbiased=False) + 1e-8)

        for _ in range(4):
            for mb in torch.randperm(stride).split(256):
                policy, value = model(states[mb], masks[mb])
                ratio = (policy.log_prob(actions[mb]) - logs[mb]).exp()
                estimate = advantages[mb] * ratio
                clipped = advantages[mb] * ratio.clamp(0.8, 1.2)
                loss = (-torch.minimum(estimate, clipped).mean()
                        + 0.5 * (value - targets[mb]).square().mean() - 0.01 * policy.entropy().mean())
                optimizer.zero_grad()
                loss.backward()
                nn.utils.clip_grad_norm_(model.parameters(), 0.5)
                optimizer.step()

        if step in args.checkpoints:
            on_checkpoint(step)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("package", type=Path)
    parser.add_argument("--difficulty", type=int)
    parser.add_argument("--scenario")
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--rollout", type=int, default=128)
    parser.add_argument("--steps", type=int, default=32768)
    parser.add_argument("--checkpoints", type=lambda arg: [int(x) for x in arg.split(",")], default=[])
    parser.add_argument("--max-steps", type=int)
    parser.add_argument("--seed", type=int, default=65319)
    parser.add_argument("--reward-scale", type=float, default=1.0)
    parser.add_argument("--discount", type=float, default=0.99, help="Discount factor for GAE and value targets")
    parser.add_argument("--text-scale", type=float, default=1.0, help="Scale for the normalized text features")
    parser.add_argument("--retry-sandbox", action="store_true", help="Replay the current episode once after a sandbox timeout")
    parser.add_argument("--initial-weights", type=Path, help="Warm-start model weights with a fresh optimizer and rollout")
    parser.add_argument("--heldout-seeds", required=True, type=lambda text: [int(s) for s in text.split(",")])
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    if min(args.workers, args.rollout, args.steps, args.reward_scale) <= 0 or not math.isfinite(args.reward_scale):
        parser.error("Worker, rollout, step and reward-scale values must be positive")
    if not 0 <= args.discount <= 1 or not math.isfinite(args.text_scale) or args.text_scale <= 0:
        parser.error("Discount must be in [0, 1] and text scale must be finite and positive")
    if args.max_steps is not None and args.max_steps <= 0:
        parser.error("Episode step budget must be positive")
    stride = args.workers * args.rollout
    if any(step < 0 or step > args.steps or step % stride for step in [args.steps, *args.checkpoints]):
        parser.error("Steps and checkpoints must be multiples of workers × rollout")
    args.checkpoints = sorted({0, args.steps, *args.checkpoints})
    if len(set(args.heldout_seeds)) != len(args.heldout_seeds):
        parser.error("Held-out seeds must be distinct")

    torch.set_num_threads(1)
    torch.manual_seed(args.seed)
    settings = {key: getattr(args, key) for key in ("difficulty", "scenario") if getattr(args, key) is not None}
    manifest = json.loads((args.package / "ga.json").read_text())
    args.max_steps = args.max_steps or manifest.get("playtest", {}).get("maxSteps", 600)
    args.out.mkdir()

    def make_env(**kwargs):
        env = GymEnv(args.package, **kwargs)
        if args.retry_sandbox:
            env.client = ReplayOnTimeout(env.client, args.package)
        return env

    with make_env() as single:
        if not isinstance(single.action_space, gym.spaces.Discrete):
            parser.error("This PPO recipe needs discrete action IDs")
        model = ActorCritic(feature_size(single.observation_space), single.action_space.n)
        if args.initial_weights:
            model.load_state_dict(torch.load(args.initial_weights, weights_only=True, map_location="cpu"))
        optimizer = torch.optim.Adam(model.parameters(), lr=3e-4, eps=1e-5)
        metadata = {"description": single.description, "versions": {
            name: version(name) for name in ("gymnasium", "torch", "numpy", "ga-env")
        }, "options": {key: str(value) if isinstance(value, Path) else value for key, value in vars(args).items()}}
        (args.out / "run.json").write_text(json.dumps(metadata, indent=2) + "\n")

        def on_checkpoint(step):
            checkpoint = args.out / f"ppo-{step}.pt"
            torch.save(model.state_dict(), checkpoint)
            metrics = evaluate(
                model, single, args.heldout_seeds, {"split": "heldout", **settings}, args.max_steps, args.text_scale,
            )
            row = {"step": step, "checkpointSha256": hashlib.sha256(checkpoint.read_bytes()).hexdigest(), **metrics}
            with (args.out / "curve.jsonl").open("a") as log:
                log.write(json.dumps(row) + "\n")
            print(json.dumps({key: value for key, value in row.items() if key != "episodes"}), flush=True)

        on_checkpoint(0)
        vector = SyncVectorEnv(
            [lambda: make_env(defaults={"split": "train", **settings}) for _ in range(args.workers)],
            autoreset_mode=AutoresetMode.SAME_STEP,
        )
        try:
            train(args, vector, model, optimizer, on_checkpoint)
        finally:
            vector.close()


if __name__ == "__main__":
    main()
