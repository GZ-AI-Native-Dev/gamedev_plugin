"""Fit greedy immediate-reward and tabular Q policies on GA train tasks."""

import math
from collections import defaultdict

from policy import MODEL_FORMAT, candidates, state_key
from rollouts import compact, package_info, rollout_parser, sample_train, seeded_random

GAMMA, ALPHA = 0.9, 0.22

def parse_features(text):
    """Parse a comma-separated list of public field names and bucket widths."""
    features = []
    for token in text.split(",") if text else ():
        name, colon, width = token.partition(":")
        width = float(width) if colon else 1
        if not name or not math.isfinite(width) or width <= 0:
            raise ValueError("Use public numeric fields in field[:bucket-width] format")
        features.append({"field": name, "width": width})
    return features

def episode(env, task, features, estimates, epsilon, policy_seed, limit, simultaneous):
    """Collect choices and per-step rewards, with independent exploration per seat."""
    view = env.request("reset", **task)
    choices = {seat: [] for seat in env.request("seats")}
    draws = {seat: seeded_random(policy_seed + i) for i, seat in enumerate(choices)}
    rewards = []
    while view["active"] and len(rewards) < limit:
        moves = {}
        for seat in view["active"]:
            observation, legal = ((view["observation"], view["legal"]) if seat == view["seat"]
                                  else (env.request("observe", seat=seat), env.request("legal", seat=seat)))
            state = state_key(observation, features)
            options = pool = list(candidates(legal))
            draw = draws[seat]
            if draw() >= epsilon:
                values = estimates.get(state, {})
                best = max(values.get(key, 0) for key, _ in options)
                pool = [(key, move) for key, move in options if values.get(key, 0) == best]
            key, moves[seat] = pool[int(draw() * len(pool))]
            choices[seat].append((len(rewards), state, key, options))
        envelope = {"moves": moves} if simultaneous else {"seat": seat, "action": moves[seat]}
        view = env.request("step", **envelope)
        rewards.append(view["rewards"])
    if view["active"] or view.get("truncated"):
        raise RuntimeError("Training episode exceeded its declared limit")
    return choices, rewards

def mean(table, counts, key, value):
    """Update a running arithmetic mean for one table entry."""
    counts[key] += 1
    previous = table.get(key, 0)
    table[key] = previous + (value - previous) / counts[key]

def main():
    """Train a frozen model and write its metadata to stdout."""
    parser = rollout_parser(__doc__, 512)
    parser.add_argument("--features", type=parse_features, default=[])
    args = parser.parse_args()
    greedy, q = defaultdict(dict), defaultdict(dict)
    counts = defaultdict(lambda: defaultdict(int))
    prior, prior_counts = {}, defaultdict(int)
    decisions = 0
    manifest, env = package_info(args.package)
    with env:
        seeds, options = sample_train(env.description["tasks"], args)
        simultaneous = env.description.get("seats", {}).get("mode") == "simultaneous"
        limit = manifest.get("playtest", {}).get("maxSteps", 600)
        for index, seed in enumerate(seeds):
            epsilon = max(0.15, 0.7 * (1 - index / len(seeds)))
            choices, rewards = episode(env, dict(options, seed=seed), args.features, q, epsilon,
                                       0xAB549C93 + index * 47, limit, simultaneous)
            for seat, transitions in choices.items():
                for i, (step, state, key, _) in enumerate(transitions):
                    reward = rewards[step][seat]
                    mean(greedy[state], counts[state], key, reward)
                    mean(prior, prior_counts, key, reward)
                    following = transitions[i + 1] if i + 1 < len(transitions) else None
                    end = following[0] if following else len(rewards)
                    target, discount = 0, 1
                    for frame in rewards[step:end]:
                        target += discount * frame[seat]
                        discount *= GAMMA
                    if following:
                        estimates = q.get(following[1], {})
                        target += discount * max(estimates.get(k, 0) for k, _ in following[3])
                    previous = q[state].get(key, 0)
                    q[state][key] = previous + ALPHA * (target - previous)
                    decisions += 1

    q_prior, q_counts = {}, defaultdict(int)
    for estimates in q.values():
        for key, value in estimates.items():
            mean(q_prior, q_counts, key, value)
    training = {**options, "n": len(seeds), "offset": args.offset, "decisions": decisions, "states": len(greedy)}
    identity = {"id": manifest["id"], "version": manifest["version"], "digest": env.description["digest"]}
    with args.out.open("x", encoding="utf-8") as handle:
        handle.write(compact({"format": MODEL_FORMAT, "game": identity, "training": training,
                              "features": args.features, "greedy": {"states": greedy, "prior": prior},
                              "qLearning": {"states": q, "prior": q_prior}}) + "\n")
    print(compact(training))

if __name__ == "__main__":
    main()
