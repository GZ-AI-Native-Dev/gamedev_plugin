---
name: ga-engine-unity
description: Build an original Game-Anything project for the `--engine unity` route and export a browser-playable WebGL package with deterministic shared rules and the standard gates. Not for native builds or projects that use a browser-native renderer.
---

# Browser export from the C# editor

**Requires editor activation.** The scaffold, doctor and browser shell have mock coverage.
For a live export, sign in to `Unity Hub` and activate the personal edition.

1. Run `npx ga doctor`. Use `Unity Hub`, the `Unity` 6 LTS editor and its WebGL
   Build Support module. The owner signs in to Hub and activates Personal in Settings →
   Licenses. A local license cache is a presence check. A successful editor run confirms
   build access. Use the editor executable printed by the doctor as `GA_UNITY_EDITOR`.
   [Editor activation](https://docs.unity3d.com/Manual/ManualActivationCmdMac.html)
2. In a checkout, run `node harness/cli/ga.mjs init <package> --id <id> --title "<title>" --engine unity`.
   Keep the build at `game/web/index.html` and the rules, locales and bridge in `game/`.
   Write the scene, assets and presentation in `engine/Assets` under the authoring directory
   printed by `ga init`. Set `GA_UNITY_WEB_OUTPUT` to the package's absolute `game/web` path as
   shown in `RUN.md`. `GaWebBuild.Build` generates
   a minimal sorting sample on first export and reuses it on subsequent builds. Replace its rules,
   scene and locale copy, remove the sample marker and point the explicit scene list at the
   game’s opening scene. Use one editor
   process per project and keep generated editor caches out of the package's playable tree.
3. If the editor CLI is available, use it to inspect and drive the open editor. This integration
   requires version 6.0 LTS or later and supports two hosts. The CLI setup commands are `unity setup codex` and
   `unity setup claude`. For an MCP client use `unity mcp configure <client>` when that
   client needs the stdio server, or register `unity mcp` using the vendor's instructions.
   Agent setup and editor pipeline access are optional for the export command.
   [Editor CLI and MCP](https://docs.unity.com/en-us/unity-cli/replace-mcp-server-unity-cli) ·
   [Editor agent plugin](https://docs.unity.com/en-us/ai/unity-plugin/about-unity-plugin) ·
   [Editor CLI release notes](https://docs.unity.com/en-us/unity-cli/release-notes/2026/november)
4. From the package root, export with the editor and save the exit status, build log,
   elapsed time and output sizes:

   ```sh
   source_dir="$(dirname "$PWD")/.ga-tmp/engine-source/$(basename "$PWD")"
   export GA_UNITY_WEB_OUTPUT="$PWD/game/web"
   time "$GA_UNITY_EDITOR" -batchmode -nographics -quit -projectPath "$source_dir/engine" \
     -buildTarget WebGL -executeMethod GaWebBuild.Build -logFile -
   du -sh game/web
   ```

5. Serve the **package** with `npx ga serve <package>`. Keep the generated index and
   artifact names together. The baseline uses gzip with the editor’s JS decompression fallback
   for plain static HTTP. For hosted Brotli, the corresponding files need `Content-Encoding: br`,
   and compiled WebAssembly needs `Content-Type: application/wasm`. Audit the real response
   headers before disabling fallback. Start with single-threaded WebAssembly for plain hosting.
   Start audio on a real click, check both locales and touch on the smallest phone viewport,
   and confirm input only appears when the native renderer paints.
   [Web deployment](https://docs.unity3d.com/6000.0/Documentation/Manual/webgl-deploying.html) ·
   [JavaScript interop](https://docs.unity3d.com/6000.0/Documentation/Manual/web-interacting-browser-unity-to-js.html)
6. Run `npx ga verify <package> --only launch,render,input,determinism,restart,i18n,env,world,life,anim`
   on the actual export. Investigate WebGL or WASM initialization errors with the browser
   log and check the Player build log for C# stripping and missing native imports. Browser
   playback should use `step` for the rules, while animation reads the current projection.
   Complete the other machine and review suites before acceptance. Follow the
   [engine export spec](../../kits/engine-templates/README.md).
