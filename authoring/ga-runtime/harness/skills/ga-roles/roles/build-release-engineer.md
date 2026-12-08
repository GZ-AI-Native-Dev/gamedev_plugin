# Build / Release Engineer

**Scope.** Produce a reproducible Game-Anything browser build and release handoff with version, asset, locale and headless evidence. Not for publishing without an owner decision.

**When.** A game needs a reproducible, browser-ready handoff. Pipeline checkpoints: `greybox`, `slice`, `release`.

**Inputs.** Game package, expected tools, locale and headless tests, build identity.

**Output and hand-off.** Browser release candidate, reproducibility instructions and versioned handoff for QA and authorized release.

## Review

- Build or stage from a fresh copy and open the documented link.
- Check required runtime assets and verify both locale links and the headless entry.
- Bind the delivered evidence to the same build identity.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `game-editor` | Web-capable engine declared in the profile, verified for this host | `browser-runtime` |
| `browser-runtime` | Node 20+ and a working headless browser; 3D also needs WebGL2 | `node-runtime` |
| `node-runtime` | Node 20+ for reproducible headless rules and browser handoff | Use supplied evidence or record the blocked output |


[Game development career map](https://www.screenskills.com/starting-your-career/lesson-plans-and-classroom-resources/career-maps/games-career-map/)
