# `design/audio.md` format

One file, written at stage 6 next to `design/art.md`, updated during build and polish. Sections
in this order; tables are parsed by the proposed doc lint, so keep their first columns as shown.
Use the [music direction workflow](music-direction.md) to fill in the score brief and cue sheet.

````markdown
# Audio — <game title>

## Direction
- **Feel in one line:** <e.g. "a small-town bank at closing time: warm wood, a murmuring queue,
  a till that rings true">
- **References:** <describe 2–5 sources by genre or place and cue, such as a stamp thump
  for a ruling, a soft coin pickup or a low murmur behind a bank queue>
- **Production line:** <code / open / gen, why it fits the tested vertical slice>
- **Palette:** <synth families allowed: triangle/sine tones, filtered noise, no FM bells>
- **Signature sound:** <the one sound people will remember, tied to the core rule>
- **Never:** <e.g. buzzers for mistakes, music on the title screen before a click>

## Event table
| Event | Kind | Recipe | Bus | Fires | Caption | Visual | Knowledge |
|---|---|---|---|---|---|---|---|
| approve-* | action | tick → coin | ui → sfx | input → coins land (≈400 ms) | — | coins fly vault → borrower | K2:follow when low risk |
| end-day | action (idle) | tick → whoosh | ui → sfx | input → night fade | — | lobby dims | — |
| default | event | thud | sfx | ledger card turns red | [a loan goes bad] | red card, shake | K2:violate consequence |
| shortfall | event | deny (sfx) | sfx | till opens empty | [the till is empty] | empty till, crowd steps forward | K1:violate consequence |
| won | outcome | success | stinger | end screen | [bank survives] | end card | — |
| lost | outcome | failure | stinger | end screen | [the doors close] | end card | — |

Kinds: `action` (every action kind from `actions(S)`, ids without trailing numbers), `event`
(every `S.events[].kind`), `outcome`, `beat`, `threshold`.

## Beds and music
Link the music brief's real-track board, original motif and cue-by-cue arrangement to
`design/music-cues.json`. Document tempo, meter, key, instrumentation and transitions for
every phase and ceremony.

| Layer | Recipe / source | Driven by | Range |
|---|---|---|---|
| ambience | murmur | always | fixed |
| music pad | kit music | always | — |
| music bass / pulse / lead | kit music or synchronized stems | phase floor and visible queue / vault pressure | bass 0–0.25, pulse 0.25–0.5, lead 0.5–0.75 |

Record one phase floor per public `phase()` ID and a continuously readable tension signal.
List the stable stinger ID and the visual impact frame for each ceremony.

## Mix
- Session target: -17 LUFS integrated (accept -20…-14), ≤ -1 dBTP; measured: <value, date, command>.
- Hierarchy: <stingers ≈ consequence sounds > world > UI > beds>.
- Ducking: stingers duck beds -8 dB, 30 ms / hold / 0.6 s.

## Controls and accessibility
- Mute control: <where; `data-ga-audio="mute"`>; volume sliders: <master / music / effects>.
- Captions: <where shown, style>; muted play tested: <date, result>.

## Sources and provenance
| Asset | Kind | Source | Author | Licence |
|---|---|---|---|---|
| all SFX | code | kit/ga-audio.js | Game-Anything | repo licence |

## Verification
<record the A7–A9 verdicts, the seeded ceremony and score routes, and the date and command>
````

## What a reviewer looks for

- Every action kind and consequence event has a row; the "Knowledge" column ties sounds to the
  knowledge map so misconceptions have an audible signature.
- "Fires" says *when* relative to the visual, not just "on event".
- The measured loudness line holds a real number, the command and the date, not "TBD".
