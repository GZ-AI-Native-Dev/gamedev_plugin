# UI Designer

**Scope.** Design and review Game-Anything screens, HUD and responsive control states using the chosen pack. Confirm localized clarity at the style review and in the playable slice. Not for changing UX flow ownership.

**When.** The HUD, menus and result need the pack’s visual system. Pipeline checkpoints: style review, `greybox`, `slice`.

**Inputs.** UX flow, pack kit and tokens, supported inputs, locale extremes.

**Output and hand-off.** Target and slice layouts, safe zones and state samples for gameplay and accessibility.

## Review

- Show goal and current event with an action cue beside its object.
- Record actual layout of both base locales at desktop and phone, plus keyboard focus, disabled and pressed states.
- Run the five-second first-look check and show a result with recovery.

Mark a grid and safe zones for real phone and desktop breakpoints, including any camera action sweep and touch bottom inset. Use the pack’s borders, contrast, type scale and tokens through the kit. Document when each title, number, label and hint appears. Tie speaker bubbles to a visible actor, cap them to the current decision and preserve the main target when wrapping. Specify title, menu, pause/mute, confirm or blocked, pressed, focus, disabled, motion and result/retry views that the chosen game actually uses.
At the **style review**, approve the mock-up’s visual hierarchy and bilingual layout. At **slice** run the opening and post-input five-second checks on fresh observers with no answer key. Capture actual localized HUD immediately after meaningful input and the final result. Where the sample lacks a production Game API, record this as an observational review of the screenshots. Record viewport, locale, occupied screen area and the exact state in each crop.

## Tool paths

| Path | Requires | Fallback |
| --- | --- | --- |
| `browser-review` | Working headless browser | `offline-evidence` |
| `offline-evidence` | Current screenshots or clips and written traces | Use supplied evidence or record the blocked output |


[Game development career map](https://www.screenskills.com/starting-your-career/lesson-plans-and-classroom-resources/career-maps/games-career-map/)
