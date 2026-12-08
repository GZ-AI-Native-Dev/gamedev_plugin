---
name: ga-localization
description: Write native Simplified Chinese and English game copy, set tone and glossary, check real layouts and run an independent bilingual play review. Use when building a Game-Anything slice, revising game text or adding a locale. Not for translating project documentation.
---

# Game localization

At the style review, write the title, goal and first action in both
languages. At greybox, play both openings through a result and retry. At the
slice and after material copy changes, hand the current build to an independent
reviewer using [Native-reader review](references/native-reader-review.md).

## Write from the scene

Give each line a stable key and a short note covering who says it, when it
appears, what the player can see, what they need to do, and which variables it
uses. Write each locale from that note. Check that both promise the same timing,
cost, choice and consequence. Put the prompt on the object or at the moment
where it helps. Show the rest through the world and its reactions.

- **简体中文。** 先想玩家这会儿在做什么。按钮写「收线」，浮漂一沉再说
  「咬钩了，收线！」。主语清楚时可以省略。对白让人听得出是谁在说话，
  失败提示说清眼前发生了什么。少用「进行」「已成功」「请您」和凭空造出来的名词。
- **English.** Put the action first. Use “Reel in” on the control and “Fish on! Reel in.” when the float
  actually dips. Use contractions in speech where the character would. Give a
  real cause in a loss line when the player can act on it, as in “The line went slack.”
- **Names and titles.** Name objects after what players point at. Choose names a
  character can say out loud and keep them tied to the setting. For example, one
  neighborhood grocer could be called 「周叔」 in a speech tag and “Mr. Zhou” in
  English. A game about late shop hours could be 「夜班便利店」 and “Corner Shop After Dark”.
  Read the title alone and see whether a newcomer can guess the place or activity.
  Keep a shared spelling for a recognized brand, model or name where it helps players.

## Voice and fit

Take the voice from the approved art and play. Choose a short line for each
speaker at a routine moment and under pressure. Use these as starting points.

| Style pack | Voice | 简体中文 | English |
| --- | --- | --- | --- |
| Cozy Pixel | Familiar, small acts of care | 「留两颗给奶奶。」 | “Save two for Gran.” |
| Ink and Paper | Spare, measured, tied to the scene | 「水静了。抛吧。」 | “The water’s still. Cast now.” |
| Textured Wash | Close observation, gentle timing | 「再等等，快放晴了。」 | “Give it a moment. The sky’s clearing.” |
| Low-poly Diorama | Practical calls from people at work | 「把梯子靠这儿。」 | “Rest the ladder here.” |
| Flat Vector | Direct, brisk, easy to scan | 「下单：6 箱」 | “Order 6 cases” |
| Bold Comic | Strong verbs, short bursts at impact | 「抓稳！要撞了！」 | “Hang on! We’re going to hit!” |
| Monochrome Dither | Brief, precise equipment feedback | 「断路。换根线。」 | “Open circuit. Swap the wire.” |
| Toon 3D | Playful barks timed to physical action | 「看脚下，桃子滚了！」 | “Watch your step! Peach on the loose!” |

Start with these copy budgets, then measure with the actual font and smallest
shipped view. The first screen also follows the existing `copy` checks.

| Surface | 简体中文 target | English target | Fit to prove |
| --- | --- | --- | --- |
| Title | Up to 14 characters | Up to 8 words | Clear in the title treatment |
| Action, meter label | 2–6 characters | 1–3 words | Fits with icon, number and focus ring |
| Prompt, anchored bark | 8–18 characters | 4–10 words | One thought, up to two short lines |
| Result cause or next move | 12–26 characters | 6–14 words | Reads above the retry control |

Set a budget for each tight box in actual pixels or lines. Test the largest
substitution, the longest approved name and the crowded state. Give the text
room or edit the line if it clips. Preserve readable type and accessible labels.

## Keep terms and tables aligned

Assign one concept ID to each name or term that needs to stay consistent. Keep
its meaning, context, approved forms, permitted variants and the keys where it
must appear in the game glossary. When a name is inserted with a variable,
check the name's own table key and read the assembled line in play.
See [Glossary, pseudo-locale and extra locales](references/toolkit.md) for a
working example, exact command and integration steps.

Run `npx ga verify <dir> --only i18n --json` for table coverage and
matched browser replays. Use `--only copy` for the plain-language opening and
live term introductions. Follow candidate findings into the scene and decide
which need a copy, layout or rendering fix.
