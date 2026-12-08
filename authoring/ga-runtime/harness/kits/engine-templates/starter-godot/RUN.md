# Template sample · Single-threaded scene-editor export

Follow `harness/skills/ga-engine-godot/SKILL.md` in the Game-Anything
checkout. From this package root, set `GA_GODOT` to the installed standard editor executable
reported by `ga doctor`. Install the matching export templates in the editor, then build:

```sh
mkdir -p game/web
source_dir="$(dirname "$PWD")/.ga-tmp/engine-source/$(basename "$PWD")"
"$GA_GODOT" --headless --path "$source_dir/engine" --editor --import
"$GA_GODOT" --headless --path "$source_dir/engine" --script res://sample.gd --check-only
time "$GA_GODOT" --headless --path "$source_dir/engine" --export-release Web "$PWD/game/web/index.html"
node "$source_dir/tools/compress-web.mjs" "$PWD/game/web"
```

From the Game-Anything checkout, run `node harness/cli/ga.mjs serve <absolute-package-path>`.
Open the printed URL, or add `?lang=zh-CN` or `?lang=en`. Send a sample piece left if
its size is at most the displayed limit. Otherwise send it right. **Skip** advances the test
without scoring. **Run again** restarts the same seed.

`node harness/cli/ga.mjs env <absolute-package-path>` runs the shared rules without the editor.
`node harness/cli/ga.mjs verify <absolute-package-path> --only launch,render,input,determinism,restart,i18n,env,world,life,anim,notext`
runs the initial export checks. The sample is a bridge smoke test. Replace its rules,
scene, locale tables, level data and environment declaration before shipping. Remove
`starterSample` from `ga.json` and supply a real `look` and `catalogue` profile. Full verification also requires the production and independent
review evidence for the game you create from this source.

For GPU-backed frame timing with the full desktop browser, prefix the verify command with
`GA_CHROMIUM_CHANNEL=chrome` and record the renderer used.
