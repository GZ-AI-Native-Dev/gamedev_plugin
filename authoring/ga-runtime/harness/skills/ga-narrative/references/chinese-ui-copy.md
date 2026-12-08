# 中文界面文案 (Chinese UI copy)

Most Game-Anything players so far read Chinese. This page sets the house style for Simplified
Chinese UI, barks and narrative text. Where sources differ, the choice is stated.

## Punctuation

| Rule | Example ✓ | ✗ | Basis |
|---|---|---|---|
| Full-width punctuation inside Chinese sentences, no spaces around it | 金库空了，门外的人更多了。 | 金库空了, 门外的人更多了. | sparanoid guidelines; GB/T 15834-2011 |
| No stacked marks | 关门了！ | 关门了！！ / 真的？！ | caption style guide (no `!?`, `??`, `!!`); sparanoid |
| Ellipsis is `……` (two U+2026), two character widths, never split across lines | 我的钱……还在吗？ | 我的钱...还在吗 / 我的钱…还在吗 | GB/T 15834-2011 §5 (web standards documentation translation) |
| Dash is `——` (two U+2014), two widths, never split | 信心——这才是银行的本钱 | 信心--这才是 / 信心—这才是 | GB/T 15834-2011 §5 |
| Quotes `“”`, nested `‘’`; titles `《》` | 他说：“先留够现金。” | 他说:"先留够现金." | caption style guide; GB/T 15834 |
| Line-start / line-end prohibitions: `。，、；：？！”）》` never start a line; `“（《` never end one | (layout) | | GB/T 15834-2011 §5 (web standards documentation translation); CSS `line-break: strict` helps |
| Subtitles and captions may drop `，。` and use a space (subtitle convention); **UI and narrative text keep them** | caption: 老周 没取到钱 | — | caption style guide (subtitles only) |

## Numbers, units, Latin text

- **Half-width Arabic digits** (1, 2, 3), never full-width (１２３); do not mix Arabic and
  Chinese numerals in one expression (caption style guide). Small counts in prose may be
  Chinese numerals (三个人), game quantities are Arabic (金库 12 枚).
- **No thousands commas in four-digit numbers** in prose (caption style guide); for large game numbers use
  万 (3.2 万) rather than 32,000.
- **Spacing between Chinese and Latin letters or digits**: the sparanoid guidelines put a space
  between Chinese and English words, between Chinese and numerals, and between a number and its
  unit (`10 Gbps`) but not before `%` or `°`. The caption style guide does not specify. House
  choice: **use the space** in UI and narrative (`利率 5%`, `第 3 天`, `向 Central Bank 借款`),
  apply it consistently, and prefer letting CSS handle it where supported (unverified across
  browsers; do not rely on it).
- **Units**: 枚、位、天、晚 as measure words; percentages `5%` with half-width `%`.
- **Foreign names** use the interpunct `·` (威廉·莎士比亚) (caption style guide).
- Brand or real institution names: avoid (see `accuracy-and-culture.md`).

## Voice and register

- **Short sentences**, one idea each; break at the comma rather than piling clauses. Chinese
  packs more per character, so the 16-character line is about one clause.
- **Verb-first buttons**, two to four characters: 放贷、拒绝、收回、结束今天、向央行借款.
- **Avoid translationese**: no 「进行……操作」「对……进行……」「被……所……」 chains; no 「您」
  in a game world voice unless a character would say it; controls may use 「你」 consistently.
- **One term per concept** (金库 not alternating with 保险库; 信心 not alternating with 信任),
  recorded in the glossary.
- **Period flavour sparingly**: one or two marked words per character (掌柜、账房) are enough;
  half-classical prose is hard to scan and fails the reading budget.
- **Dialect and slang** only with a native reader's review; it reads as caricature quickly.
- **Numbers with meaning first**: 「门外又多了三个人（信心 −10）」, world first, number second.

## Typography in the browser

- System font stack with CJK fallbacks, for example
  `"PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif`. Self-host a subset only if the art bible needs a
  specific face (missing glyphs fall back silently, see `ga-build`).
- Body text ≥ 18 px at 1080p (the `ga` readability gate); CJK text needs more line height than
  Latin: 1.6–1.8 is common practice (unverified as a standard).
- `lang="zh-CN"` on the root so fonts and line breaking pick Chinese rules.
- Never letter-space Chinese for emphasis; use weight or colour.

## Lint (automatable)

`checklist.md` lists the regular expressions and how to run them over every visible string:
half-width `,.!?;:` adjacent to a Han character, stacked `！！ ？？ ？！`, `...` or a single `…`
inside Chinese text, full-width digits, missing space between Han and Latin/digits (warning
only, house style).

## Sources

- sparanoid, *中文文案排版指北 (Chinese Copywriting Guidelines)*,
  Chinese copywriting conventions.
- the caption style guide Partner Help Center, "Simplified Chinese the timed caption guide".
- GB/T 15834-2011 《标点符号用法》, §5 punctuation positioning, via web standards documentation's Chinese translation news
  item (w3.org/zh-hans/news/2013/translation-of-gb-t-15834-2011-part-5/). The full standard was
  not opened (other sections unverified first-hand).
- web standards documentation, *Requirements for Chinese Text Layout 中文排版需求* (clreq), Group Note Draft 2026-11-04:
  ellipses and two-em dashes are not split across lines.
