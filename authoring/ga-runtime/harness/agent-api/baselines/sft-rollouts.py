"""Export successful, public-view tool demonstrations from a GA train split."""

from rollouts import compact, informed_policy, package_info, rollout_parser, sample_train

SYSTEM = ("Play the game through the GA tools. Start with ga_observe. Take one decision at a time "
          "by calling ga_act with the current turn, a legal action ID, and its parameters if required. "
          "Read the tool result before taking the next decision. Continue until finished.")

def demonstration(env, policy, task, title, limit):
    """Collect one transcript with only seat-local observations and tool results."""
    view = env.request("reset", **task)
    seats = env.request("seats")
    if len(seats) != 1:
        raise ValueError("SFT export currently supports solo scenarios")
    seat = seats[0]
    messages = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": title}]

    def call(name, arguments, turn, reward=None):
        call_id = f"ga_{len(messages)}"
        result = {"turn": turn, "done": not view["active"], "observation": env.observe(view="text"),
                  "tools": env.tools()}
        verdict = view.get("outcomes", {}).get(seat)
        if verdict:
            result["verdict"] = {key: verdict[key] for key in ("success", "outcome", "score")}
        if reward is not None:
            result["reward"] = reward
        messages.extend([
            {"role": "assistant", "content": None, "tool_calls": [
                {"id": call_id, "type": "function", "function": {"name": name, "arguments": compact(arguments)}}]},
            {"role": "tool", "tool_call_id": call_id, "content": compact(result)},
        ])

    env.seat = seat
    call("ga_observe", {}, 0)
    for turn in range(limit):
        if not view["active"]:
            break
        move = policy("act", observation=view["observation"], legal=view["legal"])
        action = {"id": move} if isinstance(move, str) else move
        view = env.request("step", seat=seat, action=action)
        call("ga_act", {"turn": turn, **action}, turn + 1, view["rewards"][seat])
    if len(messages) > 4 and (view.get("outcomes", {}).get(seat) or {}).get("success"):
        return messages

def main():
    """Write JSONL demonstrations and print their collection summary."""
    args = rollout_parser(__doc__, 32).parse_args()
    manifest, env = package_info(args.package)
    with env:
        spec = env.description
        if not (spec.get("observationSpace") and manifest.get("baselines", {}).get("informed")
                and spec.get("seats", {}).get("mode", "turn") == "turn"):
            raise ValueError("Use a turn game with declared observations and a rule-aware arena policy")
        seeds, options = sample_train(spec["tasks"], args)
        tools = [{"type": "function", "function": {
            "name": "ga_observe", "description": "Read the public game view and legal moves.",
            "parameters": {"type": "object", "properties": {}, "additionalProperties": False}}}]
        for entry in env.tools(legal=False):
            function = entry["function"]
            params = function["parameters"]
            params["required"].insert(0, "turn")
            params["properties"] = {"turn": {"type": "integer", "minimum": 0}, **params["properties"]}
            tools.append({**entry, "function": {**function, "name": "ga_act"}})
        title = f'Play {manifest.get("title", spec["id"])}. {spec["capabilities"][0]["description"]}'
        successful, tool_schema = [], compact(tools)
        with informed_policy(args.package, manifest) as policy:
            for index, seed in enumerate(seeds):
                policy("reset", policySeed=(0x73291A00 + index * 47) & 0xFFFFFFFF)
                messages = demonstration(env, policy, dict(options, seed=seed), title,
                                         manifest.get("playtest", {}).get("maxSteps", 600))
                if messages:
                    successful.append({"messages": messages, "tools": tool_schema})
    if not successful:
        raise RuntimeError("The informed policy produced no successful demonstrations")
    with args.out.open("x", encoding="utf-8") as handle:
        handle.writelines(compact(row) + "\n" for row in successful)
    identity = {"id": spec["id"], "version": manifest["version"], "digest": spec["digest"]}
    print(compact({"game": identity, "split": "train", "attempts": len(seeds),
                   "successful": len(successful), "out": str(args.out)}))

if __name__ == "__main__":
    main()
