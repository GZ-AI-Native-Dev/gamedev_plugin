---
name: game-anything
description: Make an original browser game whose outcomes follow the real rules of its domain. Use for a new Game-Anything package, owner checkpoints, playable feedback and release. Agent training is enabled by default. Not for quizzes, lesson apps or copies of existing games.
---

# Game-Anything

Every game must meet the [product rules](references/product-rules.md); work by the
[working rules](references/working-rules.md).
In material published in this repository, describe references by genre and mechanism and put optional credits in the central acknowledgements. The product rules describe the reference-line exception for genre and style guidance. When a user names a reference, use it in the design process and in private notes for that user.
For a mod, world or scenario inside a game the player already owns (Minecraft, Civilization,
Cities: Skylines, GTA V, Stardew Valley, Terraria, Skyrim), or a request.json from the GameHub
learn page, use [ga-mod](../ga-mod/SKILL.md) instead.
Read [the harness workflow](../../README.md#make-the-first-playable-build). Run
`npx ga help` to confirm the CLI works. In an existing project, open the current build first
and read the last owner verdict and any `production/STATE.md`.

## Clarify

Use the [kickoff interview](references/interview.md). Ask one short message about choices that
change the experience, with one recommended default per question and room for an answer in the
owner's words. Choose a playable reference from the matching [genre teardown](../ga-game-design/teardowns/)
and record the genre, mechanism, teardown and comparison moment in `brief.md` and `design/concept.md`.
Use the [acceptance protocol](references/acceptance.md) to choose the reference. Show playable
style packs and a genre template whose loop fits. Compatible preview packs can guide the
style review, greybox and provisional slice. Record the pack status and the owner's decision
on the style, and check pack approval when applying the release contract. Use the
[team guide](../ga-roles/README.md) to propose roles and tools that fit the game and the host.
Filter the gallery with `npx ga styles --question --engine <engine> --lang <locale>`.
Preview a team with `npx ga team <dir> --profile <draft-profile.json> --lang <locale>`.
After confirmation, use `npx ga team <dir> --plan --profile <confirmed-profile.json>` to save the plan.
Use [Craft routing](#craft-routing) to pick the skills for those roles before their first build work.
Capture the prompt and reply verbatim in `requirements.json.userWords`, including chosen option
expansions. Map every decision to a checkable requirement. Mark delegated choices `assumed: true`.
Run `npx ga spec-check <dir> --lint` on the frozen contract before applying the template. Keep
requirements frozen until the owner approves a change.
Use the announced defaults for an explicitly authorized provisional build and leave owner verdicts pending.

## Show the look and play

For a new directory, start with the runnable [style review scaffold](../../README.md#style-review-scaffold).
Use the platforms, locales and evidence requirements agreed in the brief.

1. **Approve the style.** Mock up the title, world, main action and interface in the game's art style
   at each supported platform and shipped locale. Record the stills
   in `production/evidence/target-set.json`. Open `npx ga checkpoint <dir> style` and record the
   owner's actual response. Save the expanded art package for the greybox and slice.
   [Checkpoint commands](../../README.md#checkpoint-commands)
2. **Start from a template.** Use [activity first](../ga-game-design/references/activity-first.md)
   and [domain sourcing](../ga-domain/SKILL.md). After the owner approves the style, add
   the selected template to the game directory with
   `npx ga init <dir> --adopt --id <id> --title "<title>"` and the agreed `--template <family> --style <pack>` options.
   Replace the sample rules and theme. Preserve a working action, feedback, result and retry.
   Record `domain` and the declared claims in `ga.json`. The knowledge claim needs `knowledgeGoal`.
   Follow the [catalogue profile](../../README.md#catalogue-profile) for house release settings.
3. **Greybox.** Give a player about two minutes from start to a result and a retry. Use the
   first minute to observe whether a newcomer understands the goal, acts and reads the reply.
   Teach controls in the scene. Show the goal, prompt the first move at its object, show what changed
   and cue the next action. Use everyday words. Open `npx ga checkpoint <dir> greybox` and record the
   owner's response. Fix the action, prompt or feedback that caused a stall.
4. **Slice.** Finish a complete replayable loop, with clear results and the approved look.
   Show the visual reviewer openings on each declared platform and locale, plus mid-play and result. Watch a newcomer play with the normal guidance.
5. **Feedback.** Give the owner a playable link. Have them play the named reference first,
   then the candidate and record their attainment estimate, four grades and exact comments.
   Let those comments drive two or three playable rounds with build identities, mapped
   requirements, fixes and retests. For solo work, ask another player to review, or prepare a
   fresh review ticket with `npx ga session blind <dir> --host manual` and use a separate session.
   Keep owner grades and acceptance pending until the owner actually plays. For larger releases follow [production](../ga-production/SKILL.md) to add content through
   the same data path.

At either checkpoint, append `--revision <revision> --verdict approve|revise --note "<owner's words>"` to record the response.
If you use `--still <path>`, pass the same path when you open and record the review.
Open a new revision after making the requested changes. If the installed CLI lacks the checkpoint
command, leave the decision pending and use the [installation guide](../ga-start/references/first-local-install.md).
Keep checkpoints, references and reviews in the local workspace. When verifying a package for
distribution, use `--evidence-dir` for evidence stored outside the game directory.
[Package layout](../../kits/schemas/package-layout.json)

## Craft routing

At clarify, note which of these problems the game needs to solve. The accountable role loads the
linked skill before the listed checkpoint and brings its checks or play evidence to the slice.
One person can cover several rows. For an existing build, follow the row that matches the observed defect.

| Trigger | Role and timing | Read |
| --- | --- | --- |
| Scarce resources, rewards or a dominant action | Economy / Balance or Systems Design, before greybox tuning | [Economy and balance](../ga-economy-balance/SKILL.md) |
| Opponents, allies or autonomous cast with gameplay decisions | Gameplay Programming with Systems Design, before the first encounter | [NPCs and opponents](../ga-npc-behavior/SKILL.md) |
| Seeded maps, cases or encounters that affect play | Level Design and Engine / Tools Programming, before authoring the generator | [Procedural content](../ga-procedural-content/SKILL.md) |
| Following camera, contact feedback or a decisive ceremony | Art Direction and Gameplay Programming, at the style review for framing and greybox for motion | [Camera and game feel](../ga-camera-feel/SKILL.md) |
| Multiple input modes, touch layout or remapping | Gameplay Programming with UX and Accessibility, at the style review for layout and before greybox input | [Controls and mobile play](../ga-input-controls/SKILL.md) |
| Persistent runs, unlocks, Continue or a content migration | Gameplay and Build / Release Programming, before the first save format | [Saves and progression](../ga-save-progression/SKILL.md) |
| Turn-taking, co-op, rivalry or simultaneous moves across seats | Systems Design, Gameplay Programming and RL Environment Engineering, at clarify and greybox | [Multi-seat play](../ga-multi-seat/SKILL.md) |
| Traversal, forces or contacts that decide outcomes | Gameplay Programming with RL Environment Engineering, before tuning the first maneuver | [Physics tuning](../ga-physics-tuning/SKILL.md) |

## Verify and deliver

Ship translated tables for the declared locales. With agent support, match seeded play
between browser and headless, and supply legal actions, public observations, rewards, verifiers,
difficulty levels, train and held-out seeds, random and informed baselines and a run card.
With the knowledge claim, keep [sourced rules](../../README.md#learning-and-agent-evidence).
If the requirements additionally claim learning, record the same player's first and fifth runs,
randomized-rule ablation and a short transfer assessment outside the game.

The portfolio requires both claims, `zh-CN` and `en`, and evidence under the
[catalogue profile](../../README.md#catalogue-profile).
Run `npx ga verify <dir>` on the candidate. Treat automated results as entry gates and diagnostics.
Keep independent requirement, art and first-play evidence tied to that build. For delivery,
provide the browser and headless launch commands, locale links, check results, the play-first
record and the owner verdict. Any grade below B blocks release. When asked to publish,
run `npx ga verify <dir> --profile portfolio --level auto` for Auto admission and confirm the [release conditions](references/acceptance.md#four-grades-and-the-release-floor).
