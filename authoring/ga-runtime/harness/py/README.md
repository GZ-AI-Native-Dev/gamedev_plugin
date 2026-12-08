# Python helpers for Game-Anything

`ga_harness` is a source-checkout library for Python tooling. Python is used for
[training and baseline policies](../agent-api/baselines/), [evaluation](../../eval/),
and [audio measurements](ga_harness/audio/).
The `ga` command remains in JavaScript. Run it from the checkout with
`node harness/cli/ga.mjs`.

## Library

- `ga_harness.core.browser.serve` starts `ga serve <dir> --raw` and stops it on exit. Use it as a
  context manager and read the preview URL from its `base` attribute.
- `ga_harness.core.browser.open_browser` returns a browser or raises
  `BrowserLaunchError`. Pass an active synchronous Playwright session. Use
  `browser_launch_failure` to format a launch error.
- `ga_harness.core.env.open_env` opens the repository's `ga_env.Env` client.
  Use it as a context manager for a headless JSON Lines session over the
  existing Node runtime.

## Setup and tests

Use Python 3.11 or later for the complete test setup, which includes the `verifiers` extra.
Run these commands in a checkout with the npm dependencies installed.
From the repository root, in an active virtual environment, run:

```sh
pip install -e 'harness/py[dev]' -e 'harness/agent-api/python[multiagent,verifiers]'
python -m playwright install chromium
python -m pytest harness/py/tests harness/agent-api/python eval/tests -q
```

The base packages and the multi-agent adapter support Python 3.10. On that version,
install with `pip install -e 'harness/py[dev]' -e 'harness/agent-api/python[multiagent]'`.
Use the same browser install and test commands. The grading adapter's integration test requires the extra.

These are the Python tests CI runs. They open a real Chromium page through `serve`, check browser
launch errors, reset and step a headless game through `open_env`, run the audio measurements, the
baseline trainers and the evaluation studies.
