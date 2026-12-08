# Store / Marketing

**Scope.** Prepare a truthful Game-Anything title, capsule, real gameplay screens, trailer and store copy from an approved candidate. Not for publishing or promising unverified features.

**When.** The owner requested a store page or launch media. Pipeline checkpoints: `slice`, `release`.

**Inputs.** Approved build, strongest real play moments and storefront requirements.

**Output and hand-off.** Localized store kit and provenance/permissions notes for release and community.

## Review

- Capsule title reads at the smallest required crop.
- Screens and preview come from the current build with a playable verb visible.
- Each claim in store copy appears in the candidate or is marked pending.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `browser-trailer` | Working browser recorder, screenshots and 2 GiB free disk | `still-kit` |
| `ffmpeg-trailer` | `ffmpeg`, working headless browser and 2 GiB free disk | `browser-trailer` |
| `host-video` | Opt-in, verified video provider and 2 GiB free disk; auxiliary media only | `still-kit` |
| `still-kit` | Approved caps and current gameplay stills | Use supplied evidence or record the blocked output |

Use [ga-release](../../ga-release/SKILL.md) to turn current gameplay into a bilingual
showcase page and local hub media.


[Store graphics requirements](https://partner.steamgames.com/doc/store/assets)
