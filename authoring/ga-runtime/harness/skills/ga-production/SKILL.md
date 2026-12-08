---
name: ga-production
description: Turn the chosen activity into a playable Game-Anything slice and grow it through content milestones. Use after concept selection to plan, build, review or resume a game whose domain drives the rules. Not for choosing the activity or grading a finished build.
---

# Game production

Follow the [pipeline](../../README.md#make-the-first-playable-build) for the style mock-up, short playable
round, finished slice and owner feedback. Choose the slice's decisions with
[activity first](../ga-game-design/references/activity-first.md) and source the rules with
[ga-domain](../ga-domain/SKILL.md). Players see a world, roles and actions. The domain
governs what choices cost and what happens next.

## Pipeline v2 milestones

Use the chosen playable template, style pack and team. Run the style checkpoint before
polishing. Run the two-minute greybox checkpoint with the goal, first action, visible
consequence, next cue, result and retry. Finish the full loop, check each shipped locale and show
the visual reviewer the six current screenshots. Use two or three playable owner feedback rounds.
Keep the procedure and evidence for each decision with the build.

For a larger build, add maps, encounters or scenarios through the existing data loader.
Use stable IDs, a normal unlock path and a recorded replay. Rerun an earlier seed and check
the new decision in both locale layouts and headlessly. Keep the build, launch command,
representative seed, owner feedback and next playable increment in `production/STATE.md`.
Use [the acceptance evidence](../../README.md#learning-and-agent-evidence) for the
domain rules, human play and the agent sandbox.

## Existing release workflow

Use the chosen genre card and the [workflow routing table](workflows/README.md) to select
the workflow. Choose the [engine template](../ga-build/SKILL.md#engines) for the core interaction,
create the package with `npx ga init`, and set `ga.json.workflow`. For a hybrid, use the core
loop's workflow and add the second genre's checks to the relevant milestones. A workflow's
JSON adds to [_base.json](workflows/_base.json). Keep its required headings and paths and use
the [templates](templates/README.md) and [data contract](DATA.md).

In the concept, record two candidate premises with different places, eras, verbs or scale.
In the PRD, record the selected activity, session and progression model, camera and interaction
layout, visual palette, and tone the owner chose. In art and UX planning, test alternative ways to
frame the same decision, such as a close-up with object cues and a wide view with a compact HUD.
Pick what makes the playable action clearest. Record the final selection and compare it against
sibling profiles before producing assets. [Catalogue profile](../../README.md#catalogue-profile)

## Production artifacts for expanded releases

Write the named artifacts and review the exit evidence before moving forward. Start
`production/STATE.md` at 立项 to capture preproduction decisions, then link the current milestone
once planned. Record the artifact or build, evidence path, verdict and owning role in that log or
the current milestone. A failed review sends work back to its owner. An unrun required check stays `NOT_RUN`
and blocks the transition. At the slice exit, review the fantasy and playing experience, visual
identity, technical risks and whether the team can produce another pack on the same pipeline.
Phase reviews check decisions and quality. The `production` suite checks the artifact contract on disk.

| Phase | Write | Exit evidence |
| --- | --- | --- |
| 1. 立项 | `design/concept.md`, then `ga.json.workflow` | One specific promise, an original screen with a verb on a world object, and observable KEEP IF / KILL IF. Compare two nearby games on the interaction and run the concept ablation veto. |
| 2. Product and game design | `design/prd.md`, `design/design.md` with `ga-game-design` | The frozen requirement IDs have acceptance evidence specified. Walk a seeded full loop, win, loss and recovery on paper. Size the release and slice in maps, routes, factions, encounters or equivalent content. Name the agent capability, verifier, observation boundary, train and held-out splits and difficulty window. Record the locale, device and input commitments. |
| 3. World and cast | `design/narrative.md` with `ga-narrative` | Read each recurring role in silhouette at gameplay distance. Show what that role does to the state and what the player can do about it. Check that the world's reactions follow its systemic rules. |
| 4. Systems and economy | `design/systems.md`, `design/balance.json`, workflow specifications | Walk a normal transition, a bad policy and a recovery. Price the opportunity cost, give numeric tunables units and bounds, and state how different policies will be compared. Define data boundaries, inputs and outputs for each system the slice needs. |
| 5. Level and content design | `design/levels.json`, `design/levels/<beat>.md`, level data and workflow-specific plans | Walk the route or stage from the starting state through its exit. Check camera, affordances, pressure, recoverability, consequential ceremony and the tempting wrong move. Match each played beat ID to the level plan and a separate document. Budget the slice by distinct decisions and link its normal unlock paths. |
| 6. Art preproduction | `design/references.md`, `design/art.md`, three actual frames and `design/style-frames.json`, then `design/assets.json` | Build three treatments of the same representative gameplay scene. Vary at least two axes per pair among stylisation, palette, camera and visual conceit. Select one and declare the [art line](../ga-art-direction/references/art-lines.md). Approve the hero treatment in engine before batching. Use one recorded anchor for generated derivatives. |
| 7. Audio and UX | `design/audio.md`, `design/audio-events.json`, `design/flow.md` with `ga-audio` and `ga-ux-flow` | Walk the first meaningful action, a missed input, collision or failure, retry, pause and mute. Every critical event has a world cue. Test both required locale layouts and the flow with audio off and reduced motion. |
| 8. Milestone and playtest plan | `design/production.md`, `production/milestones.json`, `production/<milestone>.md`, `production/STATE.md`, `design/playtest.md` | Each planned increment has playable scope, owners, dependencies, exit commands and a handoff. Give blind players the isolated package. Before recruiting, choose comparable scored runs, a genuine stopping point and a route plan for timing the slice. |
| 9. Build and review | `game/`, current milestone evidence, updated `production/STATE.md` | Build the graybox, run to a terminal state and reset. Prove the shared headless rules and the shipped locales on the slice, then collect owner feedback through playable revisions. Deliver successive content milestones, content complete and polish. Fill gameplay-dependent workflow data from runs on the corresponding build. |

A risky verb can be tested immediately after 立项 in a timeboxed throwaway prototype: a single
verb in a representative situation, one result and exact tuning values. Set KEEP IF / KILL IF before
the run. Open the result on the target viewport, capture a shot and compare one real input with
an idle run. Isolate high-risk transitions such as landing, camera handoff or dynamic routing and
verify the transition in motion. Carry the replay and measured values into the PRD if it earns
further work.

## Milestones across sessions

| Milestone kind | Exit |
| --- | --- |
| Graybox | A fixed seed goes from clean launch through real input and a core loop to an outcome, then restarts. Run `npx ga validate <pkg> --only launch,render,input,determinism,restart,coreLoop`. Save the input trace and observed states. |
| Vertical slice | Ship a near-release-quality loop through an outcome and the next playable objective. Prove at least 60 minutes of distinct content on the same build and time the routes below. Run `npx ga validate <pkg>`, `npx ga playtest <pkg>` and `npx ga validate <pkg> --only production,notext,ux,feel,env,i18n`. Obtain independent art and blind reports before checking `art,blind` on that build. Record replay intent, voluntary time and run-by-run scores. Run the headless mastery and coverage checks. Add one representative data row through the loader and replay an old seed. |
| Content increment | Land a playable pack with changed IDs, schema validation, representative seed or replay, and regression of the existing slice. Time the distinct new material, trace its unlock path and check its knowledge rules on fresh held-out cases. Run `npx ga validate <pkg>`, `npx ga playtest <pkg>` and `npx ga validate <pkg> --only production,env,i18n`. |
| Content complete | Reconcile release commitments against the inventory and retest new routes and cross-system interactions. Run `npx ga validate <pkg>`, `npx ga playtest <pkg>` and `npx ga validate <pkg> --only production,assets,spec,env,i18n`. |
| Polish | Run the full `npx ga verify` on the release candidate, with evidence from independent spec, art and blind reviews. Record final owner acceptance before publish. |

Use `npx ga validate <pkg> --only production` to inspect the artifact contract during production.
Save milestone output under `production/evidence/<milestone>/`. The full `npx ga verify <pkg>`
writes `qa/verification.json` for the candidate. `production` checks planned gate names and artifact structure.
Record actual run results separately in milestone evidence so a future check can remain `NOT_RUN`
while an earlier milestone closes. Advance only when that milestone's exit gates and review pass.

### Prove the hour of play

List the playable encounters, routes or objectives by ID. For each entry, identify the decision
that changes, the world consequence, associated knowledge rule IDs and how a player reaches it
from a clean launch. Include a launch-to-resolution route and follow its reward, collection,
upgrade or world-state change into a different next objective. Keep choices and outcomes as
visible in the world as the opening. Review the screen-filling scene, visible roles, actions on
world objects, staged outcomes and art-integrated HUD. A narrow standalone minigame can have its
own shorter release brief. The 60-minute minimum applies when claiming a production vertical slice.

Time active play on the actual build at normal speed. Use one or more legal routes and count
shared stretches once. Count a variant when its constraints change the decisions a player makes
and what can happen. Exclude retries of already timed content, AFK time, mandatory waits,
grinding, repeated traversal and cosmetic variants. Save route, seed or save, start and end
markers, measured active seconds, excluded intervals and evidence links per entry. Sum the
distinct entries to at least 3,600 seconds. Unplayed estimates can guide planning. They do not
count toward the exit.

Collect the blind report and the timed content inventory on the same build. Use the report to
see the first purposeful action, how the tester understood a loss, and whether they chose to
return. A brief first run can lead to an hour of distinct routes, and repeated voluntary play can
extend past that hour. Judge both with [the evaluation protocol](../game-anything/references/acceptance.md).

Plan two or three feedback rounds starting on the playable slice. Give the owner a launch URL
and controls. In the current milestone, record each played build, exact feedback, affected
requirement IDs, repair and retest. Update frozen scope only with the owner's approval.
Repeat the independent checks affected by changes. Use the final revision for acceptance.

Keep locale keys and task references alongside each playable content increment. Inspect both
locale layouts at representative moments and exercise a headless task on the new content.
Use fresh held-out evaluation cases, and check that the same action trace still produces the
same outcome in the browser and headless runner.

At the start of a session, read `production/STATE.md`, the named milestone, frozen requirements
and relevant workflow. Inspect the live build and rerun the named entry or repro before accepting
any earlier verdict. End each session with the build identifier, seed, actual gate results and
evidence paths, active risks, and one executable next action.

For a large 4X, author a playable civilization per scoped country. Plan the country roster,
eras, region packs, and checks in the full-game design. Begin with a representative regional
conflict using a small faction roster and a complete path to victory or loss. Store faction
profiles, techs, map regions, unit stats and scenarios in `game/data/` under stable IDs. Have
the runtime load these tables, validate links and replay a baseline campaign before adding the
next region. Use the same pattern for districts and services, RPG encounters, and waves. A new
row uses the current engine rules. A new system gets an explicit design change and migration for
persisted IDs. Keep package-local content sources and bounds with the data.
