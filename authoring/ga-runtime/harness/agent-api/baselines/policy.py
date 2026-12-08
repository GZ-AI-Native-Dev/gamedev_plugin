"""JSONL baseline policy helpers for the Game-Anything arena."""

import json
import math
import os
import random
import sys
from pathlib import Path

SAFE = (1 << 53) - 1
MODEL_FORMAT = "ga.baselines.v2"


def parameter_value(schema, fraction):
    """Build a valid parameter value for the declared JSON schema subset."""
    if "enum" in schema:
        values = schema["enum"]
        return values[min(len(values) - 1, int(fraction() * len(values)))]
    kind = schema["type"]
    if kind == "object":
        properties = schema.get("properties", {})
        return {field: parameter_value(properties[field], fraction)
                for field in schema.get("required", properties)}
    if kind == "array":
        minimum = schema.get("minItems", 0)
        limit = min(minimum + 3, schema.get("maxItems", minimum + 3))
        length = min(limit, minimum + int(fraction() * (limit - minimum + 1)))
        return [parameter_value(schema["items"], fraction) for _ in range(length)]
    if kind == "boolean":
        return fraction() >= 0.5
    if kind == "string":
        return "a" * schema.get("minLength", 0)
    lower = schema.get("minimum", min(-1, schema.get("maximum", 0) - 1))
    upper = schema.get("maximum", max(1, schema.get("minimum", 0) + 1))
    t = fraction()
    if kind == "integer":
        lower = max(-SAFE, math.ceil(lower))
        upper = min(SAFE, math.floor(upper))
        value = lower * (1 - t) + upper * t
        floor = math.floor(value)
        return min(upper, max(lower, floor + int(value - floor >= 0.5)))
    return min(upper, max(lower, lower * (1 - t) + upper * t))


def random_move(legal, rng):
    """Choose a legal action ID and sample any declared parameters."""
    action = rng.choice(legal)
    if "params" in action:
        return {"id": action["id"], "params": parameter_value(action["params"], rng.random)}
    return action["id"]


def candidates(legal):
    """Yield the same parameter prototypes the Python trainer fits."""
    for action in legal:
        action_id = action["id"]
        if "params" not in action:
            yield f"0:{action_id}", action_id
            continue
        seen = set()
        for slot, fraction in enumerate((0.0, 0.5, 1.0)):
            params = parameter_value(action["params"], lambda: fraction)
            key = json.dumps(params, sort_keys=True)
            if key not in seen:
                seen.add(key)
                yield f"{slot}:{action_id}", {"id": action_id, "params": params}


def state_key(observation, features):
    """Bucket configured numeric observations for lookup in a frozen table."""
    buckets = []
    for feature in features:
        value = observation.get(feature["field"]) if isinstance(observation, dict) else None
        ratio = value / feature["width"] if type(value) in (float, int) else math.nan
        bucket = math.floor(ratio) if math.isfinite(ratio) else None
        buckets.append(bucket if bucket is not None and abs(bucket) <= SAFE else None)
    return json.dumps(buckets, separators=(",", ":"))


def model_table(model, kind):
    """Return a learned table whose action slots match the Python trainer."""
    if model.get("format") == "ga.baselines.v1":
        raise ValueError("Cannot read ga.baselines.v1: action slots are ambiguous. "
                         "Refit with harness/agent-api/baselines/train.py.")
    if model.get("format") != MODEL_FORMAT or kind not in model:
        raise ValueError("Incompatible baseline model")
    return model[kind]


def run(kind):
    """Serve reset and act over arena's stdin/stdout protocol."""
    model = None
    if kind != "random":
        file = os.environ.get("GA_BASELINE_MODEL")
        if not file:
            raise ValueError("Set GA_BASELINE_MODEL to a frozen model from harness/agent-api/baselines/train.py")
        model = json.loads(Path(file).read_text(encoding="utf-8"))
        table = model_table(model, kind)
    rng = random.Random()
    for line in sys.stdin:
        request = json.loads(line)
        if request["op"] == "reset":
            rng.seed(request["policySeed"])
            move = None
        elif request["op"] == "act" and model is None:
            move = random_move(request["legal"], rng)
        elif request["op"] == "act":
            state = state_key(request["observation"], model["features"])
            estimates = table["states"].get(state, {})
            scored = [(estimates.get(key, table["prior"].get(key, 0)), option)
                      for key, option in candidates(request["legal"])]
            best = max(score for score, _ in scored)
            move = rng.choice([option for score, option in scored if score == best])
        else:
            raise ValueError("Unknown policy operation")
        print(json.dumps(move), flush=True)
