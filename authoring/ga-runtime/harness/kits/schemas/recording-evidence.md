# Recording evidence

`ga record <package> --serial` captures desktop and phone in sequence. Use `--trusted-input`
to click or tap every replay action on its marked control and verify its resulting state
against the planned replay. The default uses the action API. The video manifest identifies
the input and whether the video itself has audio.

For a fixed-step game, set `--tick-ms <logical interval>`. The recorder spaces ordinary
actions on that interval and preserves the opening, ceremony and ending holds. The manifest
gives the measured source video time per tick under `pacing.tickToSourceSeconds`. The
per-clip `cuts` map source ranges to highlight time.

An audio companion remains a separate file. Use `--audio-evidence <package-relative JSON>`
to link the audio and probe report and check matched event timing. Each recorded clip needs
an entry. Declare the offset from audio time to source video time and provide at least one
timestamped ceremony, phase change or ending step for that clip.

```json
{
  "clips": {
    "win-desktop": {
      "file": "qa/video/win-desktop.ogg",
      "probe": "qa/audio.json",
      "sourceOffsetSeconds": 0,
      "events": [{ "step": 14, "audioSeconds": 9.04 }]
    }
  }
}
```

The check compares the supplied event timestamps against the capture's source timeline
with a 120 ms tolerance. Keep the probe results and spectrogram with the audio when
sharing the evidence.
