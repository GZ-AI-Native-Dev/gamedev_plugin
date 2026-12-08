---
name: ga-multi-seat
description: Design local shared-screen, pass-and-play or host-driven multi-seat games in Game-Anything. Use for turn order, simultaneous commitments, seat privacy, fair resolution and replay. Not for online transport, matchmaking or implementing rollback netcode.
---

# Multi-seat play

Name the deal between seats before picking controls. A two-player dispatch game can give each seat one
courier and make the bridge a shared bottleneck. Each player submits a route, then both see who waited
and why. Decide which information is shared, what gets revealed after commitment and how a player can
read another seat's intent from the world. Block one round and a rematch first.

## 1. Write a seat and round contract

Record stable seat IDs, how devices or hot-seat turns claim them, who is active, which actions are
allowed, each seat's private facts, and the outcome if someone cannot act. Use turn mode when one
choice should respond to the last. Use simultaneous mode when commitments should be independent.

| Boundary | Visible to each seat | State change |
| --- | --- | --- |
| Round ready | Common map, own dispatch order and available actions | Both active |
| First commitment | Own choice and any public ready marker | Buffer the move for its seat |
| Round resolves | Commitments the rules reveal, bridge outcome and wait cost | Resolve once from the pre-round state |
| Round ends | Shared result and each seat's own record | Remove finished seats from future action |

On a shared screen, choose fully shared facts or an explicit pass-and-play reveal. A pass screen
clears private cards, announcements and focus from the previous seat before the next player reveals
their own view. Promise privacy from normal play only to the degree the device can deliver. Raw
snapshots and a shared browser session expose host data to someone inspecting the runtime.

## 2. Resolve in the shared runtime

1. Declare `env.seats` and expose the required browser runtime following the
   [environment contract](../../kits/schemas/game-api.md#browser-replay-and-environment-v2).
   Implement seat-projected `observe` and `legal`. In turn mode `active` names the acting seat and
   inactive masks are empty. In simultaneous mode submit a single `moves` envelope for active seats.
2. Validate every submitted move against the same pre-step state. Treat a partially committed round
   in the UI as pending. Define how a commitment changes or expires, when a wait action is available,
   and what happens if a device disconnects. Commit joint moves once. Resolve contests through an
   explicit rule such as alternating priority on a bridge or a visible initiative token. Reverse
   submission order with the same seat choices and compare the entire post-round state.
3. Test distinct per-seat reward and outcome, a draw, and the end of play for one seat while another
   is active where supported. For v2, verify `terminated`, `truncated` and reason at their exact
   boundaries. Clear pending local choices on reset, restore and rematch. Save after a resolved round
   and reproduce the next round after restoring. If partial commitments need to survive a checkpoint,
   include them in its explicitly supported state contract and protect private payloads.

## Checks

```sh
ga verify "$game" --only input,env,determinism
ga arena "$game" --split heldout --n 64 --policies informed,random
```

Set `game` to the package directory. Select the declared multi-seat scenario with `--scenario`
when it differs from the default. In the arena report, inspect results by seat and paired seed.
For symmetric design, swap roles on each seed and examine seat advantage across a matched sample.
When asymmetry is intended, document the different win conditions and check each seat has a viable
route. Add matched policies where seats in a larger game require different strategies.

- For local simultaneous play, use a [joint input witness](../../kits/schemas/game-api.md#live-input-witness)
  with distinct seats and a changed public outcome. The witness dispatches its gestures in order.
  It checks the application's real batching path. Manually test both orders, a missing commit and
  overlapping real gestures on the declared devices.
- Use `counterfactual` variants for seat-specific facts. Compare the entire public observation,
  legal mask and active status for seats that cannot know each fact. Include ready markers and
  player-facing captions in a separate browser review.
- Play with two people through the first disagreement, result and rematch. Record which seat could
  explain the outcome, input conflicts and any wait without progress. Show the visual reviewer the
  changed seat views and decisive moment.
