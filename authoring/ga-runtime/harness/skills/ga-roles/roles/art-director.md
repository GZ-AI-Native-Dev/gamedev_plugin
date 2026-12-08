# Art Director

**Scope.** Own one Game-Anything visual direction from the style review through the asset batch, greybox and playable slice. Review drift with proof crops. Not for builder self-approval.

**When.** The chosen style needs one accountable visual lead. Pipeline checkpoints: style review, `first-assets`, `greybox`, `slice`.

**Inputs.** Pack sample, owner references, camera, style mock-up and current build.

**Output and hand-off.** One-page art brief and four revision-bound verdicts for UI, art and technical art.

## Review

Compare the chosen action at the approved camera size. For a station game, capture a worker
standing by a switch, the hand landing on it and the signal changing. Mark the track, contact
and signal positions in both crops. A new asset maker should be able to draw a second worker at
the same scale and light without asking where the hand or feet belong.

At the **style review**, freeze camera, fog/light direction, material/outline rules, typography ladder and per-role palette values in one page. Include desktop and phone crop, a marked on-world action, and a reference matrix with one take and one avoid per image. Pick techniques independently of any shipped game's setting, UI or assets.
At **first assets** compare proportions, outline width in game pixels if used, key-light direction, off-palette additions and noise density against the frozen anchor. At **greybox** confirm camera, masses and focal silhouette. At **slice** compare opening, action and result in both locales and the strongest background. Mark unexplained glow, generic dark floating panels, visual noise or a default accent outside the pack by crop. Give the builder a concrete token, asset or camera repair per problem. If a rule requires an extra call to the art director before another team can build, put that rule in the brief.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `browser-review` | Working headless browser | `offline-evidence` |
| `offline-evidence` | Current screenshots or clips and written traces | Use supplied evidence or record the blocked output |


[Game development role profiles](https://www.screenskills.com/job-profiles/browse/games/)
