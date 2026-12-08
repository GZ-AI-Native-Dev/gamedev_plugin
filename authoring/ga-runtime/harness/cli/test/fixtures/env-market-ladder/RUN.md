# Corner Market ladder

```sh
market="$(mktemp -d)/env-market-ladder"
node harness/cli/test/fixtures/materialize.mjs env-market-ladder "$market"
node harness/cli/ga.mjs serve "$market"
```

Open the printed game URL. Append `?lang=zh-CN` for Simplified Chinese or
`?lang=en` for English. The shop opens on a rated market when a fresh opponent is
in range. Choose a crate, set the shelf price if you wish, and open the till.
After closing, select **Champion replay**. The gold ring marks the champion's
choice at a decision where the paths differed. The dashed ring marks your choice.
Pause and advance one move at a time to see the effects on the shop. **Back to shop**
returns to your closing receipt.

**Find rival** takes the next available rated market. **Reopen** starts a free
run. Use `?seed=17` to start a particular free run and compare it with the local
champion on the same seed. Free runs leave your rating alone.

The game exercises perishable inventory allocation under uncertain demand. The
headless environment retains the original solo and rival scenarios, train and
held-out splits, and rules verifier. The browser rates solo score comparisons on
eight public showcase scenarios. Regenerate the published traces into a fresh file
with the arena and replace the fixture copy when updating its rules or policies.

```sh
node harness/cli/ga.mjs arena "$market" --split showcase \
  --policies random,informed --n 8 --ladder .ga-tmp/market-ladder.json
node --test harness/cli/test/human-ladder.test.mjs
```

The standalone fixture vendors the [human ladder kit](../../../../skills/ga-environment/kit/human-ladder.md).
The test checks that its copy stays in sync.
