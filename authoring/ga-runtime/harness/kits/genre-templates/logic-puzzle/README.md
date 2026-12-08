# Logic puzzle

Lantern Exchange is a three-wire patch board. Trace each signal through the plugs and light every marked socket. Two authored boards lead into a seeded final board. The shift ends after three tests.

From a source checkout, run:

    node harness/cli/ga.mjs serve harness/kits/genre-templates/logic-puzzle

Use the in-game language button to switch between English and Simplified Chinese. Append ?seed=17 to replay a generated board. Each operation consumes one move. Undo removes the last plug. The hint button points to a probe, explains its required input, then suggests a move or an undo. After a result, retry the same boards or generate a new final layout.

## Variants

    node harness/kits/genre-templates/build.mjs logic-puzzle curtain .ga-tmp/curtain
    node harness/kits/genre-templates/build.mjs logic-puzzle snowline .ga-tmp/snowline

Curtain Callboard uses Ink & Paper and a backstage cue-light tester. Snowline Relay uses Cozy Pixel and a ridge beacon patch bay. Each variant has its own source order, probe layouts, bay masks and generated-board settings.

In rules/<theme>.json, masks use bit 1 for straight, bit 2 for cross lanes 1–2, and bit 4 for cross lanes 2–3. Probes use [one-based bay, zero-based output lane, zero-based input identity]. Lane order starts at the top. For generated boards, each tap lists a bay and the output lanes to mark. The generator takes those readings from a seeded valid connection. The verifier accepts every physically satisfying layout.

Run node build-rules.mjs --check inside a package to check the shipped rule bundle. Run node --test harness/kits/genre-templates/logic-puzzle/rules.test.mjs from the checkout to test the resolver and generator.
