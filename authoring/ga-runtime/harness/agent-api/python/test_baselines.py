"""Exercise baseline training and the public arena and run-card entry points."""

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[3]
MARKET = ROOT / "harness/cli/test/fixtures/env-market"
BASELINES = ROOT / "harness/agent-api/baselines"


def cli(*args, **env):
    """Run ga in the checkout and capture its result."""
    return subprocess.run(["node", "harness/cli/ga.mjs", *args], cwd=ROOT, text=True,
                          capture_output=True, check=True, env={**os.environ, **env})


def read_json(path):
    """Load a CLI artifact."""
    return json.loads(path.read_text(encoding="utf-8"))


def test_market_trains_and_replays_frozen_baselines(tmp_path):
    out = tmp_path / "market.json"
    training = subprocess.run([
        sys.executable, "-B", BASELINES / "train.py", MARKET, "--n", "256", "--offset", "4",
        "--out", out, "--features", "forecast:2,aged:2,fresh:3,price:3,day:7",
    ], cwd=ROOT, capture_output=True, text=True, check=True)
    saved = out.read_bytes()
    model = json.loads(saved)
    assert model["format"] == "ga.baselines.v2"
    assert json.loads(training.stdout) == model["training"]
    assert model["training"]["split"] == "train"
    assert model["training"]["n"] == 256
    assert model["training"]["offset"] == 4
    assert model["training"]["decisions"] > 256
    assert len(model["qLearning"]["states"]) > 5
    assert model["greedy"]["prior"]["0:crate-half"] == -30
    assert model["greedy"]["prior"]["0:crate-full"] == -60
    assert model["qLearning"]["prior"]["0:crate-half"] != -30

    policies = [str(BASELINES / name) for name in ("random-policy.py", "greedy.py", "q-learning.py")]
    result = json.loads(cli("arena", MARKET, "--policies", ",".join(policies), "--split", "heldout",
                            "--n", "8", GA_BASELINE_MODEL=str(out), GA_PYTHON=sys.executable).stdout)
    assert result["seats"] == 1
    assert all(task["seed"] >= 400000 and task["split"] == "heldout" for task in result["tasks"])
    assert [row["policy"] for row in result["table"]] == policies
    for row in result["table"]:
        assert row["n"] == 8
        assert row["rate"] == row["wins"] / row["n"]
        assert row["interval"][0] <= row["rate"] <= row["interval"][1]
    assert result["table"][2]["wins"] > result["table"][1]["wins"]
    assert out.read_bytes() == saved


@pytest.mark.parametrize("policy,table", [("greedy.py", "greedy"), ("q-learning.py", "qLearning")])
def test_learned_policies_reject_ambiguous_v1_action_slots(tmp_path, policy, table):
    model = tmp_path / "legacy.json"
    model.write_text(json.dumps({
        "format": "ga.baselines.v1", "features": [],
        table: {"states": {"[]": {"3:send": 10, "0:wait": 1}}, "prior": {}},
    }), encoding="utf-8")
    result = subprocess.run([sys.executable, "-B", BASELINES / policy],
                            env={**os.environ, "GA_BASELINE_MODEL": str(model)},
                            input='{"op":"reset","policySeed":7}\n', capture_output=True, text=True, timeout=10)
    assert result.returncode != 0
    assert result.stdout == ""
    assert "ga.baselines.v1: action slots are ambiguous" in result.stderr
    assert "Refit with harness/agent-api/baselines/train.py" in result.stderr


def test_llm_replay_uses_seat_inputs_and_requires_provider_opt_in(tmp_path):
    idle = tmp_path / "idle.json"
    cli("arena", MARKET, "--seeds", "23", "--policies", "idle", "--trace", idle)
    source = read_json(idle)["table"][0]["episodes"][0]
    records = []
    for frame in source["trace"]["frames"]:
        decision = frame["decisions"]["player"]
        inputs = {key: value for key, value in decision.items() if key != "move"}
        assert sorted(inputs) == ["legal", "observation"]
        assert "seed" not in inputs["observation"]
        records.append({"input": inputs, "move": decision["move"]})
    (tmp_path / "recording.json").write_text(json.dumps(records), encoding="utf-8")
    config = tmp_path / "llm.json"
    config.write_text(json.dumps({"recordingFile": "recording.json"}), encoding="utf-8")
    replay = tmp_path / "replay.json"
    cli("arena", MARKET, "--seeds", "23", "--policies", f"llm:{config}", "--trace", replay)
    assert read_json(replay)["table"][0]["episodes"][0] == source

    (tmp_path / "prompt.txt").write_text("Run the till.", encoding="utf-8")
    (tmp_path / "memory.txt").write_text("Order stock before setting a price.", encoding="utf-8")
    live = tmp_path / "live.json"
    live.write_text(json.dumps({"host": "codex", "promptFile": "prompt.txt", "memoryFile": "memory.txt"}),
                    encoding="utf-8")
    with pytest.raises(subprocess.CalledProcessError, match="returned non-zero") as error:
        cli("arena", MARKET, "--seeds", "23", "--policies", f"llm:{live}")
    assert "opt in" in error.value.stderr
    # Inject the provider at its JS API boundary; never invoke an external model.
    subprocess.run(["node", "--input-type=module", "-e", """
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { openLlmPolicy } from './harness/agent-api/baselines/llm.mjs';
const [live, transcript] = process.argv.slice(1);
const [record] = JSON.parse(await readFile(transcript, 'utf8'));
let calls = 0;
const policy = await openLlmPolicy(live, {
  allowProvider: true,
  askModel(host, prompt) {
    calls++;
    assert.equal(host, 'codex');
    assert.ok(prompt.includes('Run the till.'));
    assert.ok(prompt.includes('Order stock before setting a price.'));
    assert.equal(prompt.split('\\n').at(-1), JSON.stringify(record.input));
    return record.move;
  },
});
assert.equal(calls, 0);
assert.equal(await policy.act(record.input), record.move);
assert.equal(calls, 1);
""", live, tmp_path / "recording.json"], cwd=ROOT, check=True)


def league_fixture(package, mode, seat_count=4):
    """Write a game with scenario-selected seat counts and parameterized bids."""
    seats = ["left", "center", "right", "rear"][:seat_count]
    scenario = "three" if seat_count == 3 else "four"
    game = package / "game"
    game.mkdir()
    shutil.copyfile(MARKET / "game/ga-kernel.js", game / "ga-kernel.js")
    bids = {"type": "object", "properties": {
        "amount": {"type": "integer", "maximum": -3},
        "shipping": {"enum": ["ground", "air"]},
        "stops": {"type": "array", "items": {"type": "boolean"}, "minItems": 1, "maxItems": 2},
        "label": {"type": "string", "minLength": 1, "maxLength": 4},
    }}
    splits = {"train": {"from": 100000, "to": 100020}, "heldout": {"from": 400000, "to": 400020}}
    manifest = {"id": "test-league", "version": "1", "env": {
        "version": 1, "capabilities": [{"id": "pricing", "description": "Choose a bid at a shared market.",
                                        "eval": {"split": "heldout"}}],
        "observationSpace": {"type": "object", "properties": {"round": {"type": "integer"}}},
        "actionSpace": {"bid": {"params": bids}, "pass": {}},
        "seats": {"mode": mode, "ids": seats},
        "tasks": {"difficulties": [0, 1, 2], "defaultDifficulty": 1, "scenarios": [scenario], "splits": splits},
    }}
    if seat_count == 3:
        manifest.update(title="Bid Board", runCard={"copy": {"en": {
            "title": "Three-way Market", "description": "Choose a bid & read the outcome.",
            "policies": {"random": "Draw a legal move."},
        }}})
        splits["showcase"] = {"from": 700000, "to": 700099}
    (package / "ga.json").write_text(json.dumps(manifest), encoding="utf-8")
    (game / "rules.js").write_text(f"""
window.GAME_RULES = {{
  init: seed => ({{ seats: {json.dumps(seats)}.slice(0, seed), bids: {{}}, tax: 0 }}),
  actions: () => [{{ id: 'bid' }}, {{ id: 'pass', idle: true }}],
  apply() {{ throw new Error('expected env.apply'); }},
  status: s => Object.keys(s.bids).length === s.seats.length ? 'won' : 'playing',
  progress: s => Object.keys(s.bids).length / s.seats.length,
  env: {{
    seats: s => s.seats,
    observe: s => ({{ round: s.turn }}),
    task: ({{ seed, scenario, difficulty }}) => ({{ count: scenario === '{scenario}' ? {seat_count} : seed % 4 + 1, tax: difficulty }}),
    setup(s, {{ spec }}) {{
      s.seats = s.seats.slice(0, spec.count);
      s.tax = spec.tax;
    }},
    counterfactual: s => [{{ ...s, tax: s.tax + 1 }}],
    apply(s, moves) {{
      for (const [seat, move] of Object.entries(moves)) s.bids[seat] = move.params ? move.params.amount - s.tax : 0;
    }},
    verify(s, seat) {{
      const own = s.bids[seat], highest = Math.max(...Object.values(s.bids));
      const best = Object.values(s.bids).filter(bid => bid === highest).length;
      const outcome = own < highest ? 'lost' : best === 1 ? 'won' : 'draw';
      return {{ score: own, outcome, success: outcome === 'won' }};
    }},
  }},
}};""", encoding="utf-8")
    return package


@pytest.mark.parametrize("mode", ["turn", "simultaneous"])
def test_league_rotates_checkpoints_and_gives_each_seat_its_own_policy(tmp_path, mode):
    game = league_fixture(tmp_path, mode)
    policy = str(BASELINES / "random-policy.py")
    roster = {policy, "random", "idle"}
    trace = tmp_path / "rotations.json"
    cli("arena", game, "--policies", "random", "--checkpoints", f"{policy},idle",
        "--seeds", "400000,400001,400002,400003", "--split", "heldout", "--trace", trace,
        GA_PYTHON=sys.executable)
    result = read_json(trace)
    assert result["seats"] is None
    assert result["seatCounts"] == [1, 2, 3, 4]
    assert sum(row["seats"] == 1 for row in result["table"]) == 3
    assert sum(row["seats"] == 2 for row in result["table"]) == 3
    for count in (3, 4):
        league = [row for row in result["table"] if row["seats"] == count]
        assert league
        for row in league:
            lineup = row["lineup"]
            assert row["n"] == 1
            assert len(lineup) == count
            assert set(lineup) == roster
            rotations = row["episodes"][0]["rotations"]
            assert len(rotations) == count
            for standing in row["standings"]:
                scores = []
                for seat in rotations[0]["assignments"]:
                    games = [r for r in rotations if r["assignments"][seat] == standing["policy"]]
                    assert len(games) == lineup.count(standing["policy"])
                    for rotation in games:
                        episode = rotation["episode"]
                        assert episode["steps"] == (count if mode == "turn" else 1)
                        scores.append({"won": 1, "draw": 0.5, "lost": 0}[episode["outcomes"][seat]["outcome"]])
                assert standing["rate"] == sum(scores) / len(scores)
                assert standing["interval"][0] <= standing["rate"] <= standing["interval"][1]

    singleton = tmp_path / "singleton.py"
    singleton.write_text("""import json
import sys

for line in sys.stdin:
    request = json.loads(line)
    if request["op"] == "reset":
        used = False
        print("null", flush=True)
    else:
        if used:
            raise RuntimeError("Policy instance was shared across seats")
        used = True
        print('"pass"', flush=True)
""", encoding="utf-8")
    single = json.loads(cli("arena", game, "--split", "heldout", "--scenario", "four", "--n", "2",
                            "--policies", singleton, GA_PYTHON=sys.executable).stdout)
    assert single["seats"] == 4
    assert single["table"][0]["lineup"] == [str(singleton)] * 4
    assert single["table"][0]["n"] == 2
    assert single["table"][0]["standings"][0]["rate"] == 0.5


def test_public_run_card_uses_localized_copy_and_rotation_scores(tmp_path):
    game = league_fixture(tmp_path, "simultaneous", 3)
    out = tmp_path / "card"
    cli("runcard", game, "--out", out, "--policies", "random,idle", "--seeds", "700000,700001")
    card = read_json(out / "run-card.json")
    assert card["sample"]["seats"] == 3
    assert card["sample"]["split"] == "showcase"
    assert card["sample"]["episodes"] == 6
    assert card["result"]["metric"] == "rotated-seat-score"
    result = json.loads(cli("arena", game, "--policies", "random,idle", "--split", "showcase",
                            "--seeds", "700000,700001", "--scenario", "three").stdout)
    assert card["result"]["standings"] == result["table"][0]["standings"]
    html = (out / "index.html").read_text(encoding="utf-8")
    for phrase in ("Three-way Market", "Choose a bid &amp; read the outcome.", "Draw a legal move.",
                   "3 seats", "Mean seat score across rotations"):
        assert phrase in html
    assert card["reproduce"]["command"].startswith("npx ga arena ")
