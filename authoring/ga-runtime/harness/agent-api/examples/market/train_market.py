"""Train an inventory and pricing policy using tabular Q-learning."""

import argparse
import json
import math
import random
from collections import defaultdict
from pathlib import Path

from ga_env import Env, VecEnv

MARKET = Path(__file__).resolve().parent
ACTIONS = ("crate-half", "crate-full", "discount", "premium", "open")


def options(info):
    """Read action IDs from the environment's legal action mask."""
    return [action["id"] for action in info["legal"]]


def features(observation, legal):
    """Bucket perishable inventory by age and use current public demand signals."""
    fresh = observation["fresh"]
    aged = min(4, (observation["aged"] + 1) // 2)
    return (observation["forecast"], aged, fresh, observation["day"] == 14,
            tuple(action for action in ACTIONS if action in legal))


def choice(q, observation, legal, rng, epsilon=0):
    """Select a legal action with epsilon-greedy exploration and random tie breaks."""
    if rng.random() < epsilon:
        return rng.choice(legal)
    values = q.get(features(observation, legal), {})
    best = max(values.get(action, 0) for action in legal)
    return rng.choice([action for action in legal if values.get(action, 0) == best])


def train(package, episodes, workers, rng):
    """Train on distinct training seeds with Q-learning and terminal cash reward."""
    q = defaultdict(dict)
    visits = defaultdict(int)
    seeds = rng.sample(range(100000, 200000), episodes)
    with VecEnv(package, workers) as env:
        active = {}
        next_episode = 0

        def launch(index):
            nonlocal next_episode
            if next_episode >= episodes:
                active.pop(index, None)
                return None
            seed = seeds[next_episode]
            next_episode += 1
            return env.workers[index].reset(seed=seed, options={"split": "train", "difficulty": 3})

        for index in range(workers):
            state = launch(index)
            if state:
                active[index] = state
        while active:
            decisions = {}
            actions = {}
            epsilon = max(0.08, 0.55 * (1 - next_episode / episodes))
            for index, (observation, info) in active.items():
                legal = options(info)
                action = choice(q, observation, legal, rng, epsilon)
                decisions[index] = (features(observation, legal), action)
                actions[index] = action
            for index, future in env.step_selected(actions).items():
                observation, reward, done, _, info = future.result()
                state, action = decisions[index]
                best = 0
                if not done:
                    legal = options(info)
                    following = q.get(features(observation, legal), {})
                    best = max(following.get(item, 0) for item in legal)
                visits[state, action] += 1
                rate = max(0.06, 0.7 / (1 + visits[state, action] / 10) ** 0.55)
                value = q[state].get(action, 0)
                q[state][action] = value + rate * (reward + 0.85 * best - value)
                if done:
                    following = launch(index)
                    if following:
                        active[index] = following
                else:
                    active[index] = (observation, info)
    return q


def evaluate(env, q, seeds):
    """Evaluate one frozen policy on unseen tasks and return verifier results."""
    results = []
    for index, seed in enumerate(seeds):
        rng = random.Random(index + 188909)
        observation, info = env.reset(seed=seed, options={"split": "heldout", "difficulty": 3})
        terminated = False
        while not terminated:
            action = choice(q, observation, options(info), rng)
            observation, _, terminated, _, info = env.step(action)
        results.append(info["outcome"])
    return results


def report(before, after):
    """Report paired held-out improvement and a distribution-free confidence interval."""
    n = len(before)
    wins = [sum(result["success"] for result in group) for group in (before, after)]
    scores = [sum(result["score"] for result in group) / n for group in (before, after)]
    delta = (wins[1] - wins[0]) / n
    radius = math.sqrt(2 * math.log(40) / n)
    return {"n": n, "before_wins": wins[0], "after_wins": wins[1], "before_mean_profit": scores[0],
            "after_mean_profit": scores[1], "win_rate_delta": delta,
            "paired_95_interval": [max(-1, delta - radius), min(1, delta + radius)]}


def main():
    """Train once, freeze, and compare against the same untrained policy."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--package", type=Path, default=MARKET)
    parser.add_argument("--episodes", type=int, default=2400)
    parser.add_argument("--workers", type=int, default=6)
    parser.add_argument("--test-episodes", type=int, default=192)
    parser.add_argument("--save", type=Path)
    args = parser.parse_args()
    if min(args.episodes, args.workers, args.test_episodes) < 1:
        parser.error("episode and worker counts must be positive")
    q = train(args.package, args.episodes, args.workers, random.Random(65319))
    if args.save:
        with args.save.open("x") as output:
            json.dump([[list(key), values] for key, values in q.items()], output)
    seeds = random.Random(501351).sample(range(440000, 490000), args.test_episodes)
    with Env(args.package) as env:
        before = evaluate(env, {}, seeds)
        after = evaluate(env, q, seeds)
    metrics = report(before, after)
    print(json.dumps({"training_episodes": args.episodes, "learned_states": len(q), **metrics}, indent=2))
    return 0 if metrics["paired_95_interval"][0] > 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
