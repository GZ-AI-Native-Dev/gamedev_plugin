---
name: ga-start
description: Install Game-Anything for your coding host, start an original browser game, or recover an existing playtest and review. Choose a playable genre template, a look and a team, then ask the owner to approve the style and try a short playable round. Not for general coding requests without a game deliverable.
---

# Start a Game-Anything project

Use the [host notes](../../../integrations/HOSTS.md) for showing work to the owner
and running a fresh review. Resolve these paths from the skill's real file location.

- [First local installation](references/first-local-install.md) pairs the workspace CLI,
  built-in template and host skill. It includes a short terminal session with the template's rules.
- [Recover a playtest and review](references/recover-review.md) finds the existing game and
  reopens its checkpoint when a new terminal starts in the wrong folder.

The examples below run from the installed workspace with `./node_modules/.bin/ga`.
When working directly from the source checkout with its dependencies present, use
`node harness/cli/ga.mjs` and pass the game package path from that checkout. A native plugin can
expose the skill before the workspace CLI is installed. Use the local installation recipe
in that case.

For kickoff, style approval, greybox, slice and delivery, follow the
[Game-Anything workflow](../game-anything/SKILL.md). When resuming, use the recovery guide
above to reopen the current build and checkpoint before proceeding.
