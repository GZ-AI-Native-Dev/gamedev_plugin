# RTS Lite

**Before the Runoff** is a short two-front dispatch game. Gather parts, build permanent culverts and assign a scout pump and a tracked rig. Work keeps moving while water approaches. Each crossing needs enough local discharge when a surge arrives.

```sh
node harness/cli/ga.mjs serve harness/kits/genre-templates/rts-lite
node harness/kits/genre-templates/rts-lite/materialize.mjs orchard .ga-tmp/my-orchard
node harness/kits/genre-templates/rts-lite/materialize.mjs mill .ga-tmp/my-mill
node harness/kits/genre-templates/rts-lite/materialize.mjs --sync-default
node harness/kits/genre-templates/rts-lite/materialize.mjs --check
node --test harness/kits/genre-templates/rts-lite/test/rules.test.mjs
```

The opening uses Simplified Chinese. Switch to English in the HUD or open with `?lang=en`. Use `?seed=17` to share a forecast sequence and `?fast=1` when scripting deterministic inputs.

Author theme and rule pairs under `themes/` and `rules/`. The art slots cover the pass, orchard and mill. The supported packs are Flat Vector, Textured Wash and Bold Comic. Keep the first gather and west construction available for the tutorial. Put a variant's own values in its paired rule table and reuse the action IDs. To verify a built game, run its `node build-rules.mjs --check` followed by the harness on a disposable copy.
