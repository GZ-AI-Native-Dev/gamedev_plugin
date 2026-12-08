# Live agent seats

`agent-seat.mjs` attaches a policy to a reset turn-based environment loaded through
`harness/cli/lib/env.mjs`. The host owns the environment and sequences inputs. Map player clicks
to `stepHuman(seat, move)` and invoke `stepAgent()` when the active seat belongs to the
policy. Both use `env.step` for legality, transitions, rewards and terminal outcomes.
Render the world from the resulting state and put the animation between turns.

```js
const policy = await openSeatPolicy('informed', { dir, env });
await policy.reset?.(0x1ca12);
const driver = createAgentSeat({
  env, seat: 'rival', policy, fallback, maxCalls: 42, timeoutMs: 5000, memorySize: 4,
});
try {
  driver.stepHuman('player', 'open');
  while (env.active()[0] === 'rival') await driver.stepAgent();
  const trace = driver.trace();
  // Save the private trace on the host.
} finally {
  await driver.close();
}
```

The policy's `act({ observation, legal, memory }, { signal })` receives only a seat
projection, the legal mask, and the last few projected observations and committed
moves. Arena JS and .py policies loaded through `openSeatPolicy` receive the fields
supported by their existing protocol. The policy seed passed to `reset` is separate from
the task seed. Use a new driver and reset the policy for each episode. Use a subprocess
for model or learned inference that can block the host thread.

The attempt budget counts started calls. A policy exception, malformed intent, or
exhausted budget routes to the fallback. A timeout aborts the call for policies that
handle the signal and suspends further policy calls for that match. The fallback
receives the same projection and may return a structured move. If it fails, the driver
uses a legal discrete idle, or the first legal discrete action if the game supplies no
discrete idle. Games with parameterized-only turns must supply a valid fallback.

Set `allowModel: true` and explicitly choose `codex` or `claude` to enable the arena's
CLI adapter. Use trusted local policies and run model matches on public showcase
tasks. Local subprocesses share the user's filesystem and process permissions. For
submitted policies or sealed evaluation, isolate policy execution from the evaluator
and all private trace files.

`trace()` returns an arena-compatible `ga.env.trace.v1` record with the initial
snapshot, applied moves, rewards, state hashes, terminal verdicts and a flag for
unfinished matches. Decision entries include the source and any fallback reason.
Storage and public replay projection belong to the host. Give the browser a view of
the world events intended for the player.
