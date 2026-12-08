# Sound Designer

**Scope.** Design and integrate Game-Anything interaction cues, ambience and mix behavior. Check timing, overlap, mute and audible evidence. Not for commissioning music or directing voice talent.

**When.** The project uses audible feedback or ambience. Pipeline checkpoints: `greybox`, `slice`.

**Inputs.** Event frequencies, pack mood, motion timing and audio preferences.

**Output and hand-off.** Event cue map, licensed sources or synthesis code and live mix evidence for gameplay and QA.

## Review

- Compare action, collision and result against their visual timestamps.
- Check level, loop joins, overlap, mute persist and autoplay gating.
- Keep important audio information visible when muted.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `pack-audio` | Compatible pack audio with an approved local or reachable source | `web-audio` |
| `ffmpeg-audio` | `ffmpeg` on this host | `web-audio` |
| `web-audio` | Node 20+ and a browser at playback time | Use supplied evidence or record the blocked output |


[Game development role profiles](https://www.screenskills.com/job-profiles/browse/games/)
