# Sources and licence

| File or output | Source and version | Licence and role |
| --- | --- | --- |
| `recipes.mjs` | Original physical-effects data, v1.0.0 | `MIT`, Game-Anything contributors |
| `physical-sfx.mjs` | Original renderer and existing kit adapter, v1.0.0 | `MIT`, Game-Anything contributors |
| `ga_harness.audio.physical_audition`, `test_physical_sfx.py` and `physical-sfx.test.mjs` | Original local export and checks, v1.0.0 | `MIT`, Game-Anything contributors |
| `physical-sfx.wav` and `timeline.json` | Local outputs generated entirely by those v1.0.0 recipes and tools | Project-original, release under `MIT` if approved for distribution |
| `README.md` and `SOURCES.md` | Original mapping, review and provenance text, v1.0.0 | `MIT`, Game-Anything contributors |

Repository [`MIT` licence](../../../../../LICENSE). Generated takes contain only mathematical noise and oscillation. There are no recordings, external audio clips or third-party code in this extension. The two runtime modules are the only files needed by a game that already has the audio kit. If distributing copied runtime modules independently, retain the project licence and record their paths, version, source and authorship in the package ledger. If exporting any individual clip for release, record its cue ID, zero-based take, recipe version, export settings, relative asset path and SHA-256 after final encoding. Check every distributed file against that record.

## Technical and design references

- Web Audio API, Recommendation of 17 June 2021, Permissive Document License. The `createBuffer` and buffer-source contracts informed the adapter. [Specification](https://www.w3.org/TR/2021/REC-webaudio-20210617/).
- Each cue records its material, duration, level, attenuation, rolloff and variants.
- Use a bank of prepared takes for frequently repeated effects.
