# Run and collect a blind playtest

Use a fresh player on a pinned build. Decide which run counts as the result before handing
off, for example the first full shift of a management game. Keep that definition in the
operator's notes. The player opens the normal localized entry at normal speed with guidance
enabled. Give them the entry and [pack instructions](../PLAYTEST-V2.md) without explaining
the goal, the correct first action or the ending criteria.

## Build and hand off

From the repository root, substitute your paths for `game` and `pack`. The output must be a
new or empty directory with an existing parent, outside the playable tree. Use a different
pack for each independent first play, even when the build is the same.

```sh
node harness/cli/ga.mjs build-id "$game"
node harness/cli/ga.mjs blind-pack "$game" --out "$pack"
node harness/cli/ga.mjs serve "$pack"
```

Use the entry URL printed by `serve` for a player on the same machine. To hand the pack to a
player elsewhere, deliver the playable folder to them and have them preview it locally.
Include the pack's `ga.json`, `RUN.md`, `PLAYTEST.md` and hidden `.ga-blind.json`. Keep the
playable files and marker intact. Keep the design, prior reports, scripts and first-look
answer key out of the handoff. The exporter copies the entire top-level directory containing
the entry. If that directory includes walkthroughs or QA materials, have the builder clean up
the game package before exporting a new candidate. The isolated preview still contains the
files it needs to run, so ask the player to stay in the rendered page.

For a prepared review session, use the following in place of `blind-pack`. It creates its
own pack with a prompt, ticket and report path. Open a fresh session rooted in that pack,
and preserve the ticket directory when returning it. The report must include the prompt's
`session.id` and `session.buildDigest` as well as the pack ID.

```sh
node harness/cli/ga.mjs session blind "$game" --host manual --out "$pack"
node harness/cli/ga.mjs session blind "$game" --finish "$ticket"
```

## Observe the first minute

- Before play, record participant label and source (`human` or `agent`), locale, viewport,
  device/input, build digest and pack ID. Ask whether they saw the game, an opening frame, a
  recording, a similar build or a hint. Record which parts they saw. For a second device or
  locale with the same player, carry over the exposure from the first run.
- Start the clock when the normal opening becomes visible. Around five seconds, ask what
  they think they're doing, what outcome they want and what they'd try first. Accept an
  uncertain answer and let them act. Capture the intended action and actual attempt
  separately, with what they expected and the visible response. Keep spontaneous actions
  that happen before the question. For timed games, record
  when your questions or the tools consumed time.
- At 60 seconds or at an earlier stop, mark the first goal `reached`, `not_reached` or
  `unknown` and quote the player's understanding. Use an observable milestone for `reached`.
  Record the last visible state and the player's next intention. Record any unknown time as
  `null` or omit it. Store a new hint, reset, or concealed first-run condition as follow-up
  with its timestamp. The 60-second sample is a comparison point for the notes.
- At the result, keep the actual outcome and player's explanation together. Record whether
  they wanted to retry and whether they actually did. If they tried, record the control,
  first visible reset and one thing they changed. Ask separately before recording media or
  keeping optional telemetry. Keep returned QA material local.

## Return and merge

1. For a direct pack, recover `playtest.json` and its referenced game-only images under
   `shots/`. Use pack-relative paths for all image references. Keep unknown fields or frames
   absent and describe the gap in `pending`. For recovery after an interruption, record the
   last confirmed observation, the reason if known and the attempts already made. Use the
   [examples](evidence-examples.md) to phrase an actionable repro. A preflight error belongs
   in `blocker`. A visible game defect belongs in `issues`, with a blocker as well if the
   run could not continue. Give a fresh attempt its own record.
2. Compare `.ga-blind.json` with `ga build-id "$game"`. If the playable bytes changed,
   archive the returned pack under the build actually played and export a new one for the
   current build. Run the existing import on the matching package. A returned pack from
   prepared session uses `--finish` as above.

   ```sh
   node harness/cli/ga.mjs blind-import "$pack" "$game"
   node harness/cli/ga.mjs verify "$game" --only blind --json
   ```

3. Keep each raw return in its own pack. A successful import copies validated images to
   `qa/blind/play-*` and rewrites those references to package-relative paths. For `NOT_RUN`
   it saves the returned observations under `qa/blind/play-*/playtest.json`. A complete
   `PASS` or `FAIL` writes the single current `qa/playtest-v2.json`. Save the current report
   in local QA history before importing another complete run, and serialize imports to the
   same game. Keep the image references relative to the original game root when archiving
   its JSON. Preserve one record per player and run. In the check 2 handoff, link each raw
   report by build, pack and source, then summarize which goal, action and confusion recurred.
   Report early exits and serious issues from current-build runs even when a different
   player finished successfully. Count observations from each source separately.
   `--only blind` reads the canonical report and can still return `NOT_RUN` after an early
   attempt was successfully archived. `blind-import` exits 0 for `PASS`, 1 for a returned
   `NOT_RUN` or `FAIL` verdict, and 2 for rejected input such as a mismatched pack or build.

The importer requires a nonempty `player`, matching `packId`, Boolean `reachedEnding`,
and an `issues` array whose severities are `P0` through `P3`. The blind suite also needs
normal-play `firstPlay.goal`, `firstPlay.firstAction`, `firstPlay.result` and distinct actual
opening and result shots to issue a complete verdict. A recorded blocker or missing
evidence leaves the verdict `NOT_RUN`. With the required evidence, a P0/P1 or absence of
an ending yields `FAIL`. A complete loss can yield `PASS` if play through the ending is
documented and there are no P0/P1 issues. Source, timings, exposure and retry details are
notes for the reviewer. Check their provenance yourself before including them in check 2.

## First-look review and optional telemetry

For the screenshot comprehension check, run `node harness/cli/ga.mjs verify "$game" --only firstlook --json`.
This uses the browser and writes `qa/subsets/firstlook/verification.json`. In
`suites.firstlook.details` find `buildDigest`, `contractSha256` and the capture `rows`.
Each row includes the locale (`lang`), `phase`, local `screenshot` path and `sha256`.
An independent newcomer sees each captured image without the manifest's expected
answers. Use a different newcomer for the independent first-look ballot and for blind
play. If you also want a blind player's comments on the images, save their raw play
record before showing the images and keep those comments as follow-up.

Write `qa/firstlook.json` with `version: 1`, `buildDigest`, `contractSha256`, `reviewer`
and `screens[locale][phase]`. Copy each row's `screenshot` and `sha256` to the corresponding
entry. Keep the original images at the report paths. Add the reviewer's exact words in an
`answers` object. For `opening` ask `about`, `goal` and `firstAction`. For `after` ask
`confirmed` and `nextAction`. Use `?` for a reviewer who saw an image and could not tell.
Repeat the same `verify` command to score the ballot. Missing human review stays pending
in the handoff. If using `--firstlook-provider`, label its result as model review and
retain the current command's result including any incomplete or failed check. See
[Local first-look review](../../../README.md#local-first-look-review).

Optional [first-play telemetry](../../ga-playtest-research/SKILL.md) records attempts
and step timing in its own session JSON. Run `node harness/cli/ga.mjs playtest-summary "$trace"`
on that export. Preserve its `source`, `build`, `end`, funnel and `check2` result. A
scripted run can test the recorder and replay path. Record `ga build-id` with the trace
when its own `build` field is only a version label. It contributes tool evidence to the
handoff. The human goal, confusion, reason for stopping and desire to retry stay pending
until someone independently observes them. Keep owner acceptance and visual judgment in
their existing review records.
