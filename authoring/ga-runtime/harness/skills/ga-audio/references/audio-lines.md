# Three audio production lines

Choose the line in `design/audio.md` after testing a core verb, a pressure cue and a ceremony in
the vertical slice. The same event map, layer gains, caption/visual equivalents and loudness targets
apply to all three. Keep Web Audio playback in the browser view. A headless worker runs rules and
outcome checks with no audio dependencies. Score intensity and warning cues read the player's available
information, so neither human nor agent receives a cue about unseen future events or hidden state.

| Line | Authoring workflow | Runtime |
|---|---|---|
| Code | Build distinct materials from oscillators, noise, filters and envelopes. Start with the kit, then tune its attack, body and tail in scene. Compose or adapt the kit's four synchronized layers. | Ship the kit and game-specific recipes. Call `audio.play(cue)` and `audio.music.start()`. |
| Open | Pick individually licensed effects and a music bed or stem set. Trim the effects, align any score layers to one grid, and test every loop seam after encoding. | Bundle local audio files. Decode through `audio.load(url)`. Pass `{ buffer }` to `play` for effects and use the same music mixer for aligned stems. |
| Generated | Build an original signature sound or motif in a host audio tool or authoring API. Generate clean takes of each material and separate, compatible stems. Use one composition session or align stems in an editor. | Bundle reviewed exports through the same buffered path. Keep credentials and generation calls in authoring. |

## Open sources checked 2026-11-30

| Role | Author and file | Wording on the asset page |
|---|---|---|
| SFX | qubodup, **7 mechanical clicks and buzzes**, `mechanical.7z` (seven FLAC files). Use for physical latches, relay contacts or short mechanical state changes. | “License(s):” followed by “CC0”. [Original upload](https://opengameart.org/content/7-mechanical-clicks-and-buzzes) |
| Music | A seamless ambient loop. Use it as one pad layer or the entire bed. | “License(s):” followed by “CC0”. [Original upload](https://opengameart.org/content/project-utopia-seamless-loop) |

Both pages link to CC0 1.0 Universal. Keep the file-level author, asset page, licence and edits in
the manifest or source log. Use a stereo master as one sustained bed. Pair it with
compatible layers from its composition session or a pitch- and tempo-matched synthetic pulse.
For CC BY assets, record the version and include the required attribution and modification notice
in the workspace root `THIRD_PARTY_NOTICES.md`. [CC0 1.0 deed](https://creativecommons.org/publicdomain/zero/1.0/)

## Generated authoring

Use a host audio generation tool when it can export SFX or music. For the documented API route, the provider
documents `POST /v1/sound-generation` with `text`, optional `duration_seconds` and `loop`, and
`POST /v1/music` with either a prompt or a composition plan. Send the requests during production
from a trusted shell or authoring tool. Use the configured API credential, save successful audio
responses locally, and audition the actual exports. Confirm that the applicable provider, plan and
model terms permit distribution in the intended game. Record the terms URL and date alongside the
provider, model, prompt, job ID and edits. The music terms distinguish Indie Games from Studio
Games and publish rights by plan. [SFX API](https://elevenlabs.io/docs/api-reference/text-to-sound-effects/convert) · [Music API](https://elevenlabs.io/docs/api-reference/music/compose) · [General terms](https://elevenlabs.io/terms-of-use) · [Music terms](https://elevenlabs.io/music-terms)

With `ELEVENLABS_API_KEY` configured for authoring, these requests save two editable inputs.

```sh
curl --fail-with-body --silent --show-error https://api.elevenlabs.io/v1/sound-generation \
  -H "xi-api-key: ${ELEVENLABS_API_KEY:?configure the authoring API key}" \
  -H 'Content-Type: application/json' \
  --data '{"text":"Dry fishing reel clutch. Three uneven metal clicks and a tightening nylon rasp.","duration_seconds":0.7}' \
  -o reel-take.mp3

curl --fail-with-body --silent --show-error https://api.elevenlabs.io/v1/music \
  -H "xi-api-key: ${ELEVENLABS_API_KEY:?configure the authoring API key}" \
  -H 'Content-Type: application/json' \
  --data '{"prompt":"Eight bars, 4/4, 120 BPM, D minor. Sparse bowed bass and brushed percussion at a still lake. Clean downbeat, no intro or outro.","music_length_ms":16000,"force_instrumental":true}' \
  -o lake-bed.mp3
```

- **SFX prompt** — “One fishing reel clutch under load, three short uneven metal clicks and a
  tightening nylon rasp, dry close mic, 0.7 seconds, clean tail, no voice or backing track.”
  Generate individual attacks and tails so the game can time the action and its consequence.
- **Music brief** — fix the motif, key, tempo, time signature, bar count and first downbeat for
  pad, bass, pulse and lead. Keep two distinct stingers in the same palette and label their
  visual impact frame. A composed mix is one loop. Use stem export or separation, or edit
  independent takes to an identical decoded length and listen for doubled transients and drift.
- **Export** — retain an editable master. Cut the loops at exact sample boundaries and preserve
  equal frame counts. For a noisy ambience loop, blend an equal-power overlap from the material
  after the cut into the head, then listen through several wraps. Remove any MP3/AAC encoder gap
  or choose a format whose decoded loop is gapless on the target browsers. For a one-shot, trim
  dead air at the front and keep its natural tail.

## Package the audio

Use `kind: "audio"` in `game/assets/manifest.json`. For open files use
`source: { kind: "pack", url, author, license }`. For generated files use
`source: { kind: "generated", provider, prompt, license }`, plus `anchor: true` on the signature
export or `derivedFrom` pointing to that anchor for its variants. The current asset validator
applies `ga.json.art.line` to audio files too. Record the visual and audio choices separately in
the design documents and check the package against the declared `art.line` using
`node harness/cli/ga.mjs assets check <package>`.
