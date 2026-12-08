# Template sample · Component-editor WebGL export

Follow `harness/skills/ga-engine-unity/SKILL.md` in the Game-Anything
checkout. From this package root, set `GA_UNITY_EDITOR` to the installed editor executable
reported by `ga doctor` and build:

```sh
source_dir="$(dirname "$PWD")/.ga-tmp/engine-source/$(basename "$PWD")"
export GA_UNITY_WEB_OUTPUT="$PWD/game/web"
time "$GA_UNITY_EDITOR" -batchmode -nographics -quit -projectPath "$source_dir/engine" \
  -buildTarget WebGL -executeMethod GaWebBuild.Build -logFile -
```

From the Game-Anything checkout, run `node harness/cli/ga.mjs serve <absolute-package-path>`.
Open the printed URL, or add `?lang=zh-CN` or `?lang=en`. Send a sample piece left if
its size is at most the displayed limit. Otherwise send it right. **Skip** advances the test
without scoring. **Run again** restarts the same seed.

`node harness/cli/ga.mjs env <absolute-package-path>` runs the shared rules without the editor.
`node harness/cli/ga.mjs verify <absolute-package-path> --only launch,render,input,determinism,restart,i18n,env,world,life,anim`
runs the initial export checks. The sample is a bridge smoke test. Replace its rules,
scene, locale tables, level data and environment declaration before shipping. Remove
`starterSample` from `ga.json` and supply a real `look` and `catalogue` profile. Full verification also requires the production and independent
review evidence for the game you create from this source.
