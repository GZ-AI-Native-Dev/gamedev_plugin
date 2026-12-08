# Game-Anything studio team

The roster covers leadership, design, art, audio, engineering, quality and release. A game staffs the roles its scope needs. An active role has one accountable output owner and a tool path suited to the current machine. One person or host can take several production roles.

[Staffing rules](roster.json) · [Role cards](roles/) · [Team plan schema](../../kits/schemas/team.schema.json) · [Harness workflow](../../README.md#make-the-first-playable-build)

## When the roles run

| Pipeline v2 | Hand-off |
| --- | --- |
| Clarify | Producer records genre/template, visual dimension, style pack, optional features and user wishes in the confirmed team profile. Creative direction, systems and the domain expert settle the playable activity and actual rules. The RL engineer names the capability. Show the short proposed team and any approval-dependent tool change in the single clarify exchange. |
| Approve the style | Concept art, art direction, UX and UI show the original game at its real camera and breakpoints. The localization and accessibility roles check their parts. The owner reviews the style mock-ups here. |
| First asset batch `first-assets` | The applicable art roles supply production-ready assets, scale/motion evidence and pack provenance. The art director checks the batch against the approved style mock-ups. |
| Two-minute `greybox` | Systems, level and domain design hand off working rules, choices and outcomes. Gameplay, tooling, audio, motion, UI, UX and RL integrate. Quality observes the opening through retry. The owner reviews the greybox here. |
| Playable `slice` | The visual reviewer (the owner or someone they name) reviews current screenshots when the task changes player-facing visuals. |
| Feedback and `release` | Producer records actual owner feedback and acceptance. Build, quality and localization check the release candidate. Marketing and community prepare approved outbound materials only for requested destinations. |

UX owns what players can do and understand. Visual UI owns how the pack represents that flow. Accessibility is an independent review. Gameplay and RL engineering both work from the shared rules, with the RL role owning observation boundaries, tasks and outcome checks. · [Game development career map](https://www.screenskills.com/starting-your-career/lesson-plans-and-classroom-resources/career-maps/games-career-map/)

## Team plan

Pass the confirmed profile to `saveTeamPlan(dir, { profile })` at clarify time. Use `createTeamPlan(profile, capabilities)` for a read-only preview before the owner answers. Profile keys are `genre`, `template`, `dimension` (`2d`, `2.5d`, `3d`), `style`, `stylePack`, and `engine`, with optional `features`, `wishes` and `packFamilies`. Use the actual installed pack or a reviewed compatible family for each `packFamilies` value. `local` means the files and license have already been verified. Use reachable named sources only for a family whose specific assets and license were verified. The probe tests source reachability and never clears asset provenance.

`wishes` accepts `allowGenerated`, `fast`, `modeling` (`auto`, `hand-modelled`, `parametric`, `generated`) and `blender2d`. Ask only about wishes that matter for the proposal. Save the owner's answers and any delegated assumptions in the regular requirements record. A 2D game skips the 3D modeler. A game with an installed 3D editor may still use code or pack assets. A requested path that cannot run appears with a proposed fallback and an owner decision if it changes the requested workflow. All games still need motion, a browser game, shippable base locales and the RL environment.

The detector reads local binaries and browser GPU details. It treats API key presence and a cached component-editor licence as information. It accepts an explicit trusted host's proof of working media tools or an editor WebGL export through the `verified` adapter. It never prints credentials, activates a license or calls a generation service. Browser capture validates browser availability. Capture availability and software/hardware rendering do not establish performance on the target device.

Use `ga team <dir> --profile <draft-profile.json> --lang zh-CN` to preview, add `--plan` to
save a confirmed profile, and run `ga team <dir>` to see the saved plan. This profile
enables narrative and turns off the default economy feature.

```json
{
  "genre": "management sim",
  "template": "room-management",
  "style": "flat-vector",
  "engine": "plain",
  "features": { "narrative": true, "economy": false }
}
```

`features` is a map of supported feature names to booleans. Omitted names use the
planner's defaults. An array such as `"features": ["narrative", "music"]` enables those
features and keeps defaults for the others. Use the map to turn a default off. Supported names
are `levels`, `narrative`, `economy`, `concept`, `illustration`, `materials`, `geometry`,
`techArt`, `vfx`, `audio`, `music`, `voice`, `skeletal`, `engineTools`, `store` and `hub`.

Use `ga session <role> <dir> --phase <phase> --evidence <file[,file]> --host <host> --model <strongest-available> --run --trusted-package` for review.

## Session verdicts

- **APPROVE** when the observed evidence meets the applicable checklist. Record exactly what was assessed.
- **CONCERNS** when an item needs revision, evidence is incomplete, or the work remains provisional. Name the missing proof or the person who can provide it.
- **REJECT** when an observed defect blocks this hand-off. Name the exact repair and the evidence to rerun.

Return `role`, `phase`, `revision`, `verdict`, `checked`, `findings` and `missing`. Each finding identifies the criterion, observation, evidence and concrete fix. Mark unobserved human play, hearing or owner decisions pending. A role decision informs the existing six checks. The owner's acceptance and the visual reviewer's decision stay separate.
