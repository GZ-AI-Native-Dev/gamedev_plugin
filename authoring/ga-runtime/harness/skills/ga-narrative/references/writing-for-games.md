# Writing for games: brevity, barks, UI copy, reading budgets

## Why so short

- People scan. In Nielsen's 1997 web studies, 79 % of test users always scanned a new page and
  16 % read word by word; rewriting the same content to be concise improved measured usability
  by 58 %, scannable layout by 47 %, objective language by 27 %, all three by 124 %.
- A player is also watching the world, holding a plan and moving a pointer. Reading time is
  spent reading. Give each sentence a job in the next decision.
- Game accessibility guidance asks for simple clear language, simple text formatting, letting
  players progress through text at their own pace, and the ability to replay all narrative and
  instructions (game accessibility guidance).

## Measured reading rates (the inputs)

| Source | Measure | Value |
|---|---|---|
| Brysbaert 2019 (190 studies, 18 573 adults) | silent reading, English non-fiction / fiction | 238 / 260 words per minute (most adults 175–300 non-fiction) |
| Brysbaert 2019 | reading aloud, English | 183 wpm |
| Brysbaert 2019 (26 Chinese studies) | silent reading, Chinese | 260 wpm, words estimated at 1.5 characters each → about 390 characters per minute (6.5 per second) |
| the caption style guide, English (USA) timed text guide | subtitle maximum, adult / children | 20 / 17 characters per second; 42 characters per line; 2 lines |
| the caption style guide, Simplified Chinese timed text guide | subtitle maximum, adult / children | 9 / 7 characters per second; 16 characters per line; 2 lines |
| game-platform accessibility guidance 104 | subtitles | avoid lines over 40 characters; at most 2 lines (3 in exceptional cases) |
| web accessibility standard version 2.2.1 | time limits | users can turn off, adjust (≥ 10×), or extend (≥ 20 s warning) a time limit |

Subtitle maxima are ceilings for viewers who do nothing else; players do something else. So the
house budgets below use the **silent-reading averages** (6.5 Chinese characters/s, ~4 English
words/s), rounded down, and the subtitle line lengths for layout.

## House budgets (derived)

| Text | Chinese | English | Derivation |
|---|---|---|---|
| Bark, toast, ticker, sign | ≤ 16 characters, 1 line | ≤ 40 characters | one short Chinese or English caption line; ≤ 2.5 s at 6.5 char/s |
| Consequence line | ≤ 40 characters (2 short sentences) | ≤ 25 words | ≤ 6–7 s silent reading; fits 2–3 lines in a caption strip |
| Beat intro / briefing | ≤ 60 characters | ≤ 40 words | ≈ 10 s; player dismisses |
| Before the first action | ≤ 40 characters | ≤ 25 words | `ga-game-design` asks for an action within 30 s; reading must leave room to look and decide |
| Button label | 2–6 characters, verb first | 1–3 words, verb first | scanned, not read |
| Whole session | ≤ ~10 % of play time spent reading: a 15 min game ≤ 90 s ≈ 580 Chinese characters ≈ 350 English words of *required* text | | house rule, not from a standard (unverified as industry norm) |
| Auto-dismissing text | visible ≥ max(1.5 s, characters ÷ 6) for Chinese, ≥ max(1.5 s, words ÷ 3.3) for English; prefer player-paced | | 6 char/s and 3.3 words/s (200 wpm) sit just under the silent-reading averages; the 1.5 s floor is a house choice |

A collection should show the objects the player earned, with concise details for each entry. Keep source notes in the credits.

Audit example: the bank-run prototype's ticker (since archived) shows a line for 5 s, then fades over 0.6 s
(`style.css`). Its longest event line, about the central-bank loan, is 49 characters including
digits (41 Han), which needs about 8 s at 6 char/s. Fix: split it into the world signal (the
phone rings, coins arrive) plus a 16-character bark, with the rest in a player-paced log.

## The consequence line formula

**What happened (in the world) → why (the rule, in the world's words) → the lever.**

- 中文: 「老周没取到钱，大厅里都看见了。金库太薄，不是贷款太多。」 (27 characters: event, cause.
  The lever, the vault, is named by implication; add 「先留够现金」 if players miss it.)
- English: "Mr Zhou left empty-handed and the whole lobby saw it. The vault ran thin; lending was not the
  problem." (19 words.)

Never: "Wrong!", "Incorrect decision", a score penalty with no world cause, or a multi-paragraph
lecture. Name the lever the player controls, not a moral.

## Barks

- One line, in character, reacting to *this* state, ≤ 16 Chinese characters / 40 Latin.
- Selected by the most specific matching condition with a cooldown and a once flag
  (`characters.md`); never repeat within a few turns.
- Never the only carrier of information; the world shows it too.
- The voice of the misconception barks *before* the tempting choice. The voice of the rule
  speaks *after* the player has felt the consequence.

## UI copy

- **Verbs on buttons**, in the action's own terms: 放贷 / 拒绝 / 结束今天 · Approve / Decline /
  End day. The label says what the player does, not what will happen ("Get rich").
- **One word per concept** across the whole game: if it is 金库 once, it is never 保险库 later;
  if "confidence", never "trust" elsewhere. Keep a glossary in `narrative.md`.
- **Numbers with units and meaning**: 「信心 −10」 is a number; 「门外又多了三个人」 is a
  consequence. Show both: world first, number second.
- **Disabled states explain themselves**: 「金库不足：先收回一笔贷款」 instead of a grey button.
- **Tone split**: the world's voice may be warm and period-flavoured; controls and settings are
  plain and literal.
- **No idioms that do not translate** if the game may be localised; no puns in critical text.
- **Text is DOM text** (searchable, translatable, readable by screen readers, meets `ga`
  readability), never baked into images.

## Walls of text: what to do instead

| Instead of | Do |
|---|---|
| an intro paragraph on the domain | an evoked setting plus one line of stakes; the first action shows the world responding |
| a tutorial page | the first beat with one control; a 10-word prompt that disappears when the action is done |
| an explanation after each loss | the consequence line (≤ 40 characters) plus the visual cause highlighted |
| a lore screen | environmental vignettes and objects discovered through play |
| a long ending text | an epilogue list of short lines, one per tracked variable (`failure-and-endings.md`) |

## Sources

- Marc Brysbaert, "How many words do we read per minute? A review and meta-analysis of reading
  rate", *the language research journal* 109 (2019) 104047 (PDF read: abstract; Chinese
  section and the 1.5 characters-per-word conversion).
- The usability study, "How Users Read on the Web", the usability study publisher, 1997-09-30.
- the caption style guide Partner Help Center, "English (USA) the timed caption guide" and "Simplified Chinese
  the timed caption guide" (partnerhelp.netflixstudios.com).
- Game-platform accessibility guidance 104 (updated 2026-11-13).
- game accessibility guidance, full list (gameaccessibilityguidelines.com).
- web standards documentation, Understanding web accessibility standard version 2.2.1 Timing Adjustable.
- The bank-run prototype's `game/main.js` (`say()` strings) and `style.css` (`.ticker.fade`: 5 s delay,
  0.6 s fade), counted 2026-11-30.
