# Replay a published task in the browser

## Browser task reset

Launch packages with the task reset interface accept `window.__GA__.reset({ seed, split, difficulty, scenario })`.
Use the same descriptor with the headless runner. Omit `scenario` where the manifest does not
declare one. `window.__GA__.reset(seed)` still starts the original seeded episode.

The browser kernel is self-contained. It generates the task and applies `rules.env.setup` using
the same reset implementation as Node, then notifies the view. For packages using the shared
kernel, rebuild the shipped file from the manifest when task metadata changes.

```sh
node harness/agent-api/js/build-browser-kernel.mjs --write games/objection
node harness/agent-api/js/build-browser-kernel.mjs --check games/objection
```

See the [game API](../../kits/schemas/game-api.md#browser-replay-and-environment-v2) for the complete replay contract.
