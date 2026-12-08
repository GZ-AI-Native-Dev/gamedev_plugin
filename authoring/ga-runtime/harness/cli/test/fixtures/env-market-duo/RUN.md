# Market Row

Run from the repository root with Node and the repository dependencies installed.

```sh
node harness/cli/test/fixtures/env-market-duo/serve.mjs
```

Open the printed loopback URL. You work Clover Produce. Juniper Grocery runs its own
deliveries, price tags and till each time you open yours. Both tills settle for 14
days, and the rules compare the stores' net cash at closing. The receipt shows both
scores and actual events from the winner's highest-grossing day. Reopen starts the
same showcase so you can try a different approach. Add `&lang=zh-CN` for Simplified
Chinese, or `&lang=en` for English.

The server owns one match and writes its current private trace to
`.ga-tmp/market-row-trace.json`. Set `--trace PATH` to select another file. A reconnect
resumes the current match. Each reopen replaces the trace. A stale browser tab has
to reconnect before it can submit further moves. Use `--seed` within the manifest's
showcase split and `--difficulty` from 0 to 6 to vary the match. The live browser uses
that selected task. The standalone `ga serve` entry starts the materialized fixture with the
built-in scripted policy. Its v1 API exposes the kernel one action at a time, and
`reset(seed)` retains the market's legacy solo rules for browser/headless verification.

The default opponent is the market's informed policy. To load a trusted JS or .py
policy, pass `--policy PATH`. Model subprocesses require both flags. For example:

```sh
node harness/cli/test/fixtures/env-market-duo/serve.mjs --policy codex --allow-model --max-calls 8 --timeout-ms 5000
```

Use `--policy claude` with the same opt-in for that adapter. The informed policy takes over
after a timeout or budget exhaustion. The [seat driver documentation](../../../../skills/ga-environment/kit/README.md)
describes the projection, trace, and fallback.

```sh
node --test harness/cli/test/agent-seat.test.mjs
market="$(mktemp -d)/env-market-duo"
node harness/cli/test/fixtures/materialize.mjs env-market-duo "$market"
node harness/cli/ga.mjs verify "$market" --only env,i18n
```
