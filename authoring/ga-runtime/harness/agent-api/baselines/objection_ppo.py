"""Train or serve Objection's tabular PPO with the fixed listening controller."""

import argparse
import hashlib
import json
import math
import os
import sys
from bisect import bisect_right
from collections import defaultdict
from itertools import accumulate
from pathlib import Path
from tempfile import TemporaryDirectory

from rollouts import API, Env, compact, informed_policy, seeded_random

GAME = API.parents[1] / "games/objection"
FORMAT = "ga.objection.ppo.v1"
SEED, LANES, RULINGS = 65319, 24, 32
CHECKPOINTS = (0, 6, 12, 24, 48, 96, 192)

def key(view):
    """Identify a ruling by the visible case, act and full question."""
    return compact([view[name] for name in ("taskId", "act", "question")])

def actions(legal):
    """Mask timing actions and prefer pass when frozen scores tie."""
    return sorted((a["id"] for a in legal if a["id"] not in {"wait", "arm"}), key=lambda a: a != "pass")

def listen(legal):
    """Find the legal waiting action."""
    return next(action["id"] for action in legal if action.get("idle"))

def select(logits, observation, legal):
    """Follow the listening controller, then choose the best legal ruling."""
    if observation["phase"] == "ask":
        return listen(legal)
    scores = logits.get(key(observation), {})
    return max(actions(legal), key=lambda action: scores.get(action, 0))

def serve():
    """Load a frozen checkpoint and respond to arena JSON Lines."""
    filename = os.environ.get("GA_OBJECTION_PPO_MODEL")
    if not filename:
        raise ValueError("Set GA_OBJECTION_PPO_MODEL to an Objection PPO checkpoint")
    model = json.loads(Path(filename).read_text(encoding="utf-8"))
    if model.get("format") != FORMAT:
        raise ValueError("Invalid Objection PPO checkpoint")
    for request in map(json.loads, sys.stdin):
        move = None if request["op"] == "reset" else select(model["logits"], request["observation"], request["legal"])
        print(compact(move), flush=True)

def shuffle_rulings(source):
    """Apply the original, evaluator-only ruling shuffle inside the game rules."""
    replacements = {
        "function currentQuestion(S) { return actOf(S)?.questions[S.order[S.a][S.i]]; }": """function currentQuestion(S) {
      const index = S.order[S.a][S.i];
      const question = actOf(S)?.questions[index];
      const answer = S.ablated?.[S.a]?.[index];
      if (!answer || answer === question.answer) return question;
      return { ...question, answer, trigger: answer === 'pass' ? null
        : question.trigger ?? Math.floor(revealUnits(question.text, 'en').length / 2) };
    }
    function permutedRulings(S) {
      const random = mulberry32(S.seed ^ 0x496669be);
      return english[S.caseId].acts.map(({ questions }, a) => {
        const docket = S.tier === 'easy' ? S.order[a] ?? [] : questions.map((_, i) => i);
        const indices = docket.filter(i => !questions[i].fixed && !questions[i].tutorial);
        const answers = indices.map(i => questions[i].answer);
        for (let i = answers.length - 1; i > 0; i--) {
          const j = Math.floor(random() * (i + 1));
          [answers[i], answers[j]] = [answers[j], answers[i]];
        }
        return Object.fromEntries(indices.map((i, j) => [i, answers[j]]));
      });
    }""",
        "setup: (S, { spec }) => Object.assign(S, newHearing(S.seed, spec.caseId, spec.tier)),":
        "setup: (S, { spec }) => { Object.assign(S, newHearing(S.seed, spec.caseId, spec.tier)); S.ablated = permutedRulings(S); },",
    }
    for before, after in replacements.items():
        if source.count(before) != 1:
            raise ValueError("Ablation hook changed in the compiled source")
        source = source.replace(before, after)
    return source

def probabilities(scores, legal):
    """Return the normalized probabilities on the legal ruling mask."""
    high = max(scores[action] for action in legal)
    weights = [math.exp(scores[action] - high) for action in legal]
    total = sum(weights)
    return [weight / total for weight in weights]

def update(logits, values, batch):
    """Make four clipped gradient passes using the frozen rollout probabilities."""
    for _ in range(4):
        for question, samples in batch.items():
            scores = logits[question]
            gradient = dict.fromkeys(scores, 0.0)
            error = 0
            for legal, selected, old_log_prob, target, advantage in samples:
                probs = probabilities(scores, legal)
                ratio = math.exp(math.log(probs[selected]) - old_log_prob)
                error += target - values[question]
                if (advantage > 0 and ratio > 1.2) or (advantage < 0 and ratio < 0.8):
                    continue
                for i, action in enumerate(legal):
                    gradient[action] += ratio * advantage * ((i == selected) - probs[i])
            for action, delta in gradient.items():
                scores[action] += 0.5 * delta / len(samples)
            values[question] += 0.25 * error / len(samples)

def collect(env, lanes, logits, values, draw, task, stage_counts, limit):
    """Resume each rollout lane and collect the next batch of public rulings."""
    batch = defaultdict(list)
    for lane, saved in enumerate(lanes):
        view, steps = (env.request("restore", snapshot=saved[0]), saved[1]) if saved else (None, 0)
        for _ in range(RULINGS):
            if view is None:
                options = task()
                stage_counts[options["difficulty"]] += 1
                view, steps = env.request("reset", **options), 0
            while view["observation"]["phase"] == "ask":
                view = env.request("step", action=listen(view["legal"]))
                steps += 1
                if view["terminated"] or view["rewards"]["player"] != 0 or steps >= limit:
                    raise RuntimeError("Listening ended the episode, emitted a ruling or exhausted the step budget")
            if view["observation"]["phase"] != "decide" or steps >= limit:
                raise RuntimeError("Expected a ruling within the episode step budget")
            question = key(view["observation"])
            legal = actions(view["legal"])
            scores = logits.setdefault(question, dict.fromkeys(env.action_space, 0))
            probs = probabilities(scores, legal)
            selected = bisect_right(list(accumulate(probs[:-1])), draw())
            view = env.request("step", action=legal[selected])
            steps += 1
            target = view["rewards"]["player"] / 5
            batch[question].append((legal, selected, math.log(probs[selected]), target, target - values[question]))
            if view["terminated"]:
                view = None
        lanes[lane] = (env.snapshot(), steps) if view is not None else None
    return batch

def evaluate(env, task, seeds, name, policy, limit):
    """Replay one policy over a fixed split and summarize terminal outcomes."""
    episodes = []
    for index, seed in enumerate(seeds):
        draw = seeded_random(0x73291A00 + index * 47)
        view, total = env.request("reset", seed=seed, **task), 0
        for step in range(1, limit + 1):
            move = policy(view["observation"], view["legal"], draw)
            view = env.request("step", action=move)
            total += view["rewards"]["player"]
            if view["terminated"]:
                episodes.append({"seed": seed, "return": total, "steps": step, **view["outcomes"]["player"]})
                break
        else:
            raise RuntimeError(f"Evaluation exceeded its episode budget on seed {seed}")
    n = len(seeds)
    wins = sum(episode["success"] for episode in episodes)
    rate, z = wins / n, 1.959963984540054
    w = z * z / n
    center = (rate + w / 2) / (1 + w)
    radius = z * math.sqrt((rate * (1 - rate) + w / 4) / n) / (1 + w)
    interval = [0 if not wins else max(0, center - radius), 1 if wins == n else min(1, center + radius)]
    return {**task, "policy": name, "wins": wins, "n": n, "wilson95": interval,
            "meanReturn": sum(row["return"] for row in episodes) / n, "episodes": episodes}

def train(out):
    """Run the curriculum for both cases and evaluate both ruling conditions."""
    manifest, kernel, rules = [(GAME / path).read_text(encoding="utf-8") for path in
                               ("ga.json", "game/ga-kernel.js", "game/rules.js")]
    spec = json.loads(manifest)
    limit = spec["playtest"]["maxSteps"]
    tasks = spec["env"]["tasks"]
    splits = tasks["splits"]
    shuffled = shuffle_rulings(rules)
    meta = {"seed": SEED, "train": splits["train"], "batchSize": LANES * RULINGS, "checkpoints": CHECKPOINTS}
    for name, split, count in (("validation", "showcase", 32), ("heldout", "heldout", 128)):
        start = splits[split]["from"] + 1
        meta[name] = list(range(start, start + count))
    for condition, source in (("original", rules), ("shuffled", shuffled)):
        meta[condition + "Digest"] = hashlib.sha256(compact([manifest, kernel, source]).encode()).hexdigest()
    out.mkdir(parents=True)

    def save(name, data):
        (out / f"{name}.json").write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    save("run", meta)
    with TemporaryDirectory() as tmp, Env(GAME, _analytics_handled=True) as env, informed_policy(GAME, spec) as informed:
        package = Path(tmp)
        (package / "game").mkdir()
        for path, text in (("ga.json", manifest), ("game/ga-kernel.js", kernel), ("game/rules.js", shuffled)):
            (package / path).write_text(text, encoding="utf-8")
        with Env(package, _analytics_handled=True) as ablation:
            for scenario in tasks["scenarios"]:
                curriculum(env, ablation, informed, scenario, tasks, meta, limit, save)

def curriculum(env, ablation, informed, scenario, tasks, meta, limit, save):
    """Train one case with independently seeded task and action streams."""
    logits, values = {}, defaultdict(float)
    draw, task_draw = seeded_random(SEED), seeded_random(SEED ^ 0x21728493)
    curve, counts = [], [0, 0]
    first, last = (meta["train"][bound] for bound in ("from", "to"))
    ppo = lambda obs, legal, _: select(logits, obs, legal)

    def evaluate_split(worker, split, difficulty, name, policy, **metadata):
        task = {"scenario": scenario, "difficulty": difficulty, "split": split}
        seeds = meta["validation" if split == "showcase" else "heldout"]
        row = {**metadata, **evaluate(worker, task, seeds, name, policy, limit)}
        print(compact({k: v for k, v in row.items() if k != "episodes"}), flush=True)
        return row

    def sample_task():
        difficulty = 0 if step <= 6 else int(task_draw() < 0.5) if step <= 24 else 1
        seed = first + int(task_draw() * (last - first + 1))
        return {"seed": seed, "difficulty": difficulty, "split": "train", "scenario": scenario}

    for step in range(CHECKPOINTS[-1] + 1):
        if step in {0, 7, 25}:
            lanes = [None] * LANES
        if step:
            update(logits, values, collect(env, lanes, logits, values, draw, sample_task, counts, limit))
        if step in CHECKPOINTS:
            for difficulty in (0, 1):
                curve.append(evaluate_split(env, "showcase", difficulty, "ppo", ppo, update=step,
                                            decisions=step * LANES * RULINGS, trainStarts=counts.copy()))
            save(scenario + "-curve", curve)
    save(scenario + "-policy", {"format": FORMAT, "scenario": scenario, **meta, "logits": logits})
    policies = {
        "random": lambda obs, legal, rng: legal[int(rng() * len(legal))]["id"],
        "ruling-random": lambda obs, legal, rng: listen(legal) if obs["phase"] == "ask"
        else (choices := actions(legal))[int(rng() * len(choices))],
        "informed": lambda obs, legal, _: informed("act", observation=obs, legal=legal),
        "ppo": ppo,
    }
    report = []
    for condition, worker in (("original", env), ("shuffled", ablation)):
        for difficulty in tasks["difficulties"]:
            for name, act in policies.items():
                report.append(evaluate_split(worker, "heldout", difficulty, name, act, condition=condition))
        save(scenario + "-heldout", report)

if __name__ == "__main__":
    if len(sys.argv) == 1:
        serve()
    else:
        parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
        parser.add_argument("--out", type=Path, required=True)
        train(parser.parse_args().out)
