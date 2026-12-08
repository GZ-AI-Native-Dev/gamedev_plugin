# Composer

**Scope.** Compose Game-Anything music layers and test transitions, loop points and room for important cues during play. Not for authoring action effects, voice performances or game balance.

**When.** The scope explicitly calls for a music layer. Pipeline checkpoints: `slice`, `release`.

**Inputs.** Game pace, priority cue list, music brief and attribution.

**Output and hand-off.** Loop or score files and transitions with timing notes for sound design.

## Review

- Hear two repetitions and check loop joins.
- Demonstrate a state transition without a large gain jump.
- Music ducks under priority cues and mute is honored.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `ffmpeg-audio` | `ffmpeg` on this host | `web-audio` |
| `web-audio` | Node 20+ and a browser at playback time | Use supplied evidence or record the blocked output |


[Game development role profiles](https://www.screenskills.com/job-profiles/browse/games/)
