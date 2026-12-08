# Frost Relay

Manage materials and daylight over a six-night expedition. A warmer base
reduces tonight's fuel use and lets an agent stock timber ahead of the next
forecast. The active forecast and nearby reserves are public. Future weather,
seed-stream state and alternate rollouts stay out of the policy observation.

| Action | Effect |
| --- | --- |
| `wood`, `fiber` | Take a bundle from the indicated local source for one tick of light. |
| `haul` | Spend two ticks reaching the cache and bring back both materials. |
| `screen` | Spend wood and one tick to build windward cover, or one tick to turn an existing windbreak. |
| `mat` | Spend fiber and one tick to make a permanent insulating mat. |
| `stoke` | Commit wood to tonight's fire for one tick. |
| `wait` | Use one tick without collecting or making anything. This is the idle action. |

The night resolves once light reaches zero. Heat equals the tier's warmth
reserve plus the fuel committed for that night. The windbreak reduces the
wind term when it faces the current draft, and the mat reduces the ground
term. A zero or positive heat margin counts as a warm night. Wind and
ground losses each have a minimum of 1 even when protected. Remaining
materials and crafts carry forward. Fuel burns at night.

The three tiers reduce the reserve for the same seeded weather and terrain.
The environment uses the kernel's terminal reward (+1 for a win, −1 for a
loss, 0 during play). Its verifier reports warm nights as the score and
requires the declared target after all six nights. The random baseline
samples from the legal mask. The package's informed baseline uses the
current forecast, rotates the windbreak, builds the mat, then fuels to
cover the remaining gap and stocks up for later. It has no future forecast.

- Train seeds 100000–199999
- Held-out seeds 400000–499999
- Showcase seeds 700000–709999

From a checkout, run `node harness/cli/ga.mjs arena <package> --n 8` and
`node <package>/build-rules.mjs --check`. The local rule suite uses Node's
test runner. To play the same rules in a browser, use `ga serve <package>`
and set `?lang=en` or `?lang=zh-CN`. The URL also accepts `?seed=1`.
