---
name: ga-engine-godot
description: Build an original GDScript Game-Anything project for the `--engine godot` route and package its Web export with shared headless rules, bilingual browser controls and the standard gates. Not for native binaries or C# projects.
---

# Browser export from the GDScript editor

1. Run `npx ga doctor`. Use a supported standard `Godot` 4 editor (4.3 is the
   template's project format baseline) and the matching export templates from Editor →
   Manage Export Templates. Set `GA_GODOT` to the executable. Web export uses Compatibility
   rendering and single-threaded WebAssembly, with no activation step.
   [`Godot` Web export](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html)
2. From a source checkout, run `node harness/cli/ga.mjs init <package> --id <id> --title "<title>" --engine godot`.
   Use the sorting sample to exercise the bridge. Replace its rules, scene and locale copy with
   the game’s own design, and remove the sample marker. Write the new scene in the
   authoring workspace's `engine/`. Use the source directory printed by `ga init`. Keep
   the shared rules and locales in `game/`. Edit the `Web` preset and its HTML shell together. Keep `JavaScriptBridge`
   calls under a Web platform guard so the scene can open in the editor. Use
   `get_interface("GAEngine")` with a stable local interface.
   [Browser bridge](https://docs.godotengine.org/en/stable/classes/class_javascriptbridge.html) ·
   [Custom HTML shell](https://docs.godotengine.org/en/stable/tutorials/platform/web/customizing_html5_shell.html)
3. From the package root, import, then export with an absolute output path. Record the
   version, exit status, build log, elapsed time and sizes:

   ```sh
   mkdir -p game/web
   source_dir="$(dirname "$PWD")/.ga-tmp/engine-source/$(basename "$PWD")"
   "$GA_GODOT" --headless --path "$source_dir/engine" --editor --import
   "$GA_GODOT" --headless --path "$source_dir/engine" --script res://sample.gd --check-only
   time "$GA_GODOT" --headless --path "$source_dir/engine" --export-release Web "$PWD/game/web/index.html"
   time node "$source_dir/tools/compress-web.mjs" "$PWD/game/web"
   du -sh game/web
   ```

   Check the preset label, template version, editor variant and output directory if export fails.
   Use the script check for your actual entry scene script. The editor can write a PCK and exit
   zero while logging a script parse error. Check the log and open the export in a browser.
   [`Godot` CLI export](https://docs.godotengine.org/en/stable/tutorials/editor/command_line_tutorial.html)
4. Serve the **package** with `npx ga serve <package>`. Keep the generated .js,
   .pck and .wasm next to the generated HTML. Use WebGL 2, start audio from a real gesture and
   test both locales in mobile and desktop layouts. The baseline does not need cross-origin
   isolation headers. A project that opts into threads needs COOP/COEP and a secure origin.
   Rebuild sidecars after every export. `npx ga serve` negotiates Brotli or gzip and falls
   back to the original files. Check `Content-Encoding`, `Vary: Accept-Encoding` and
   the WASM content type with `curl -I -H 'Accept-Encoding: br, gzip' <wasm-url>`.
   Ship the engine licence and third-party notices for the export version.
   [`Godot` license guidance](https://docs.godotengine.org/en/stable/about/complying_with_licenses.html)
5. Run `npx ga verify <package> --only launch,render,input,determinism,restart,i18n,env,world,life,anim,notext`.
   Check the canvas and world coordinates for missing input targets. Keep GDScript
   animation separate from fixed-step JavaScript rules. Read the bridge's browser
   monotonic clock for deterministic sampling of idle and action animation. Report
   the revision that actually painted from `RenderingServer.frame_post_draw` after
   drawing the cast and world. Run the full verify command and independently review
   the rendered build. When the bundled browser uses SwiftShader, also measure
   frame time and art capture using an installed GPU-backed browser. Set
   `GA_CHROMIUM_CHANNEL=chrome` to select the stable browser channel and report the renderer
   and browser version with the result. [Engine export spec](../../kits/engine-templates/README.md)
6. Record a normal-speed run with trusted input.

   ```sh
   npx ga record <package> --serial --trusted-input --seed 1000
   GA_TEST_GODOT="$GA_GODOT" node --test harness/cli/test/engine-godot.test.mjs
   ```
