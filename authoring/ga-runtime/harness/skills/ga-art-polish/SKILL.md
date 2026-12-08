---
name: ga-art-polish
description: Compare live gameplay to the chosen visual target and the reference board, repair the worst defects at their source, and collect evidence for independent art review. Use after ga-art-direction. Not for choosing the initial visual target or giving the independent verdict.
---

# Art polish loop

Compare the current playable screen with the approved target. Fix the
visible problems and reshoot the affected view. The visual reviewer (the owner or someone they name) reviews the current desktop
and phone openings for supported platforms in each shipped locale, plus one mid-play frame and one result. Record the
decision on that build. The catalogue profile requires the polish rounds below.

Start with the frozen desktop and portrait target, the action strip and the reference
matches in `design/art.md`. For an existing package that lacks a target, make it before
the next round. Shoot and record round 0 on the playable slice. Pin the build, seed, action
path, locale, viewport and capture moment so the same question can be checked after a change.

## Each round N

1. **Capture the same decisions.** Start from the preceding round's frozen evidence or
   capture a new before shot if the playable build changed. Cover
   opening, crowded decision, signature action and both endings on desktop and phone.
   `npx ga art-shots <dir> --round N --all` covers the fixed shot plan on both viewports
   after the fix. Its informed replay uses the default locale and may supply only wins.
   Capture omitted beats and both locales through live play at the target layout, including
   a narrow phone with the longest strings. Use targeted recaptures while iterating.
2. **Compare three views of the same moment.** Arrange the live shot, its visual target
   and the closest board image at comparable content scale. Use the target to check camera,
   actor-to-object placement, depth, value hierarchy and HUD footprint. Use the board and
   [review rubric §5](../ga-art-review/references/rubric.md#5-comparison-procedure-pairwise-against-the-references)
   to check finish at thumbnail size and at 100%, with the diagnostic views for the defect.
   Name the shot, target, reference and first unmet criterion. Mark unmatched moments. Use
   before/after only to confirm the fix under the same conditions.
3. **Repair the cause.** Inspect the renderer, layer order, actual assets and input targets.
   Fix the worst 3–5 defects, with flagship blockers first. Start with the camera, focal
   scale, usable cast and consequential action when those are wrong. Use the
   [repair recipes](references/repair-recipes.md). Keep domain rules and world coordinates
   stable when changing presentation.
4. **Recheck in motion.** Reproduce each defect on the same seed, action and locale and
   reshoot earlier fixes that share the same layer. Run `npx ga record <dir> --round N --losing`
   after the fixes. Watch desktop and phone at normal speed, then scrub idle and the
   largest action from anticipation through settle. Use a matching local capture if the
   recorder misses a beat. A still or an older clip cannot close a motion claim.
   Run `npx ga art-check <dir> --only art` and read A15–A17 under `details.live.details.staging`.
   For an overlap, record the covered face, body or object and the offending plate. For
   floating or popping, inspect the foot and its surface on the same frame and follow the
   root across the transition. For a late response, time the first visible actor cue and then
   the physical impact separately. Add a staging case for each reproducible regression.
   [Browser witness and style-specific repairs](../ga-art-direction/references/staging.md).
5. **Check for stalled repairs.** If a flagship defect survives two comparable rounds,
   reopen the camera, art line, cast rig or state choreography that produced it. Prove the
   replacement on the same beat before polishing nearby details. Keep the original target
   and log any approved change of direction.
6. **Log** `qa/art/ROUND_NN.md`:

   ````markdown
   ```json
   {"round": 3, "flagshipDefects": 2, "ratings": {"silhouette": 3, "material": 2, "lighting": 3, "animation": 2, "effects": 3, "composition": 3, "palette": 3, "ui": 2, "identity": 3}, "fixed": ["..."]}
   ```
   ## Defects (worst first, with shot files)
   ## Fixes (files, what changed, root cause)
   ## Evidence (target, board frame, before → after, clip timestamps and coverage)
   ## Still open
   ````

   `flagshipDefects` counts the distinct flagship-level defects still visible **after** this
   round's fixes. Record a row per compared beat with the target path, board frame,
   before/after paths, clip times if relevant, seed or action, viewport, locale, criterion
   and remaining gap. Rate all nine dimensions against the reference board using the weakest
   evidenced shot. List unassessed coverage explicitly and resolve it before claiming a
   clean round. Record the automated checks and the motion ratings from rubric §5.5.
7. **Share the evidence.** `npx ga art-board <dir>` builds `qa/art/board.html` from references,
   shot metrics and round logs. Share it with the comparison rows and clips. Run the
   affected `npx ga validate <dir> --only ...` suites to check for play and layout regressions.

## Stop

Get a cold read on the playable slice while camera, cast and choreography are still cheap
to change. For completion, keep the existing minimum of five rounds, the last two each
logging `flagshipDefects: 0`, and the final full shot set from `--all`. Honor any tighter
package limits. A separate session
following [ga-art-review](../ga-art-review/SKILL.md) must pass that same round and build.

Treat every failed criterion and flagship defect from review as open on its cited beat.
Add its viewport, locale and action to the regression evidence, repair and reshoot it, then
earn the clean streak on the revised build and request fresh independent review. If a fix
requires revisiting art direction, return to the playable proof. If the production budget
ends, report the remaining defects and stop the work with art acceptance pending.

## Release checks

- Finish the scene materials and give different characters recognizable silhouettes. Use lighting
  to clarify form and keep important cues legible.
- Relax a gate, budget or threshold to pass.
- Copy assets from the reference games.
