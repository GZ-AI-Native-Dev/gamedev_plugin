# Native-reader review

Use a fresh session with the strongest model available on the chosen host.
Give the reviewer the build revision, the two direct play URLs, supported
devices, approved style and the intended audience. Give the checklist below
and the location for its report. Keep the builder's conversation and earlier
verdicts out of the session. If the host lacks a browser or the reviewer cannot
read a locale fluently, record the gap and keep that locale's judgment pending.
Mark model findings as model observations.

## First play in each language

Open independent runs of `?lang=zh-CN` and `?lang=en` with normal text and
prompts. Use the same seed through opening, one consequential decision, a
result and retry. Start by reading each language on its own. After each run,
write what you thought the game was, what you tried first, and what caused the
result, in that language. Then compare the two runs and consult the tables,
meaning notes and glossary to locate defects.

- **第一眼。** 看标题、场景和第一句提示，能说出自己是谁、要动什么吗？
  把最难懂的一句原样抄下来，改成眼前这个人会说的话。
- **中文语感。** 把按钮和对白念一遍。动作是否够明白，称呼和断句是否顺口，
  语气是否像这个角色？看输赢提示时，玩家能不能说出刚才发生了什么？
- **English voice.** Say the buttons, prompts and barks aloud. Do they sound
  like this speaker in this situation? Flag translated syntax, vague verbs,
  invented jargon and jokes that change the stakes.
- **Same promise.** Check action, quantity, unit, timing and consequence against
  the replay. Names refer to the same people and objects. A different local
  phrase can do the same work. Check longest real variable values and reserved
  terms at their actual cues.
- **Fit and switching.** Inspect opening desktop 1280×800 and phone 390×844 in
  both locales, plus any smaller supported view, a mid-play frame and a result
  frame. Read the end of the longest line. Look at glyphs, punctuation, button
  focus, canvas or text in assets, captions and accessible names. If there is
  a live picker, switch in the middle of a run and verify progress, current
  goal, legal actions and visible text.

## Record the decision

Return `role` (`localization-lead`), `phase`, `revision`, `verdict`
(`APPROVE`, `CONCERNS` or `REJECT`), `checked`, `findings` and `missing`.
Record the review model and the runs it played. For each issue give the locale,
original text, suggested native line, why it helps, and its UI location or
glossary key. Cite the seed and step or a
screenshot path. Include the observed wording and action evidence when it
changes a player's decision. Give the builder one concrete retest per issue.
Review again after material fixes on the new revision. The review contributes
to the existing playability and newcomer checks.
