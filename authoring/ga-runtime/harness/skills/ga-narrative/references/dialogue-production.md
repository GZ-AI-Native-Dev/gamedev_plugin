# Dialogue production

## Write the scene around a decision

Play two responses to a station worker's report. A short wait can let a late passenger board,
while an immediate dispatch protects the timetable. Show the passenger and ready signal before
the choice. Keep the two resulting obligations in the rule state after the conversation rejoins.
Run both branches in each locale and verify the scheduler outcomes with the same action IDs.

1. Start from an activity in the world. Record the object in reach, the immediate pressure,
   and what each person stands to gain. Separate the actual situation, what each character
   knows or believes, and what the player can observe. Show a useful clue before the decision.
2. Give each speaking turn a purpose, such as hurry, stall, bargain or cover a mistake.
   Mark what the speaker avoids saying. Give that subtext to an expression, a glance
   at a prop, a withheld reply or a change of address. Cut explanations of visible events.
3. Give each voice a rhythm, vocabulary, form of address and tell under pressure.
   Read each character's greeting, demand and admission of failure with names covered.
   Rewrite any lines that could swap speakers without changing the scene.
4. Let a character express the tempting misconception in their own words. In *Slack Water*,
   Jun wants to be first and says, “Current or no current, I’m going first.” Mei looks at the
   float. Casting into the pull loses the net. Taking shelter costs a turn and changes where
   the player can set the net. The float and net show why the two actions play differently.
5. Name choices as actions a person could take now. For each, record the state predicate,
   accepted action ID, immediate consequence, visible reaction and later callback. At a
   branch join, check promises, props and what each character witnessed. Carry the facts
   the next scene will read.

Use one physical focal point and a small set of options beside the speaker or their
object. A short player-paced subtitle is enough for most turns. Keep barks within the
[skill's reading budgets](../SKILL.md#6-words-on-screen). Let the player discover
the underlying rules through what happens in the scene.

## Author in Ink

Use the pinned dialogue compiler and `inkjs@2.4.0` runtime. The pinned package provides a JavaScript
compiler and a runtime that fits the classic `rules.js` in the browser and headless runner. An alternative dialogue compiler offers a permissively licensed core and built-in line IDs
for localization. Its official C# compiler and runtime would add a separate
toolchain and integration. The compiler includes the runtime licence in each game it produces.
[Ink](https://github.com/inkle/ink) · [the dialogue runtime](https://github.com/y-lohse/inkjs) · [Yarn Spinner core](https://github.com/YarnSpinnerTool/YarnSpinner)

Keep the source in `game/data/dialogue.ink`. Use one named knot per playable scene,
one stable locale key per line or choice and tags in the positions below.

```ink
VAR powered = false
-> DONE

=== sound_check ===
dialogue.line.jun_ready # speaker:jun # to:mei # expression:grin
{ not powered:
    dialogue.line.mei_plug # speaker:mei # to:jun # expression:watchful
}
* [dialogue.choice.start_test # action:start-test] -> DONE
* {not powered} [dialogue.choice.check-cable # action:check-cable] -> DONE
```

The project profile supports knots, boolean and integer inputs, multiline
conditional blocks, inline choice conditions and `-> DONE` exits. Use full-line
`//` notes and add `to` for a named addressee. Every spoken line names an expression
defined in the casting file. Treat Ink as a read-only projection here. The game's
state selects the knot and supplies every declared variable. Conditions and choices
are re-evaluated from that state whenever the scene is read.

Use flat keys in the existing `game/i18n/<locale>.json` tables, with `zh-CN` and `en`
in `ga.json.i18n`. Translate spoken lines, choice captions and accessibility labels.
Give translators the speaker, addressee, object, intent and available space. Review
each voice and its subtext in each language. Keep stage directions in the cue sheet.
The compiler checks all branches and declared locales, plus `life.skip` and
`dialogue.next`.

## Use one rules path

Write editable rules in `game/data/rules.source.js`. The build exposes
`dialogue(knot, variables)` to that source. It returns `{ lines, choices }`, and
each choice is `{ id, key }`. In `actions(state)` offer those IDs alongside
ordinary rules actions and the required idle action. Map each ID to an implemented
action and apply costs, commitments and scene transitions in `apply(state, action)`.
Use the existing `tags(state, action)` hook for knowledge tags. For example,
`start-test` follows the rule with the equipment powered and violates it when the signal path is open.

Base choice conditions on information the player could have discovered. Use the
ordinary public observation and legal-action interfaces, train and held-out task
splits, and verifier. Keep writer notes, private task data and tags out of public
observations. Subtitle navigation and voice belong in the view.

```sh
node harness/skills/ga-narrative/tools/compile-dialogue.mjs games/<id>
node harness/skills/ga-narrative/tools/compile-dialogue.mjs games/<id> --check
node harness/cli/ga.mjs verify games/<id> --only env,i18n,life
```

The build embeds the runtime and writes `game/vendor/inkjs-LICENSE.md`. List
`rules.js` under `reuse` in `game/assets/manifest.json` with version `2.4.0`, the
the upstream repository and the exact author and licence fields from the bundled notice
as author. Ship the compiled rules and licence with the game.

## Stage the exchange with H2

Copy `dialogue.js` and H2's `stage.js` from `harness/skills/ga-build/kit/life/` into the
package's `game/life/`. Use `makeDialogueBubble(element, { t, portrait, voice })`
with the H2 markup, a canvas, a `[data-ga-life-line]` text node and
`aria-live="polite"`. Give the first button `data-ga-dialogue-skip` and the
second `data-ga-dialogue-next`. The portrait callback receives
`(canvas, speaker, expression)`. Draw the matching expression from the game's cast.

On scene changes call `say(lines)`. On every frame call
`draw(anchor, viewport, locale, { voiced })` with the current speaker's projected
head (read `bubble.active.speaker`). This uses H2's speech witness. Use `clear()` on
interruption and reconcile the scene on reset or restore. Keep H2's timed queue for
barks. Call `showDialogueChoices(element, choices, { t, dispatch })` when the legal
options or language change. Mount the controls by the relevant actor or prop and use
the normal action dispatcher. Keep legal choices available after the player skips
speech. Check the anchor and text fit on phone and desktop.

## Cast and produce voice

Keep stable roles in `game/data/dialogue-casting.json` as a map from speaker ID to
`{ expressions, voices }`. The `voices` map is keyed by locale, with
`{ language, name, rate, pitch }` profiles for browser TTS. Keep an audition
and cue sheet with the narrative.

| Speaker | Locale | Voice or model ID | Timbre and rhythm | Audition keys | Expressions |
|---|---|---|---|---|---|
| jun | en | Samantha (browser preview) | Quick, bright, swallows an admission | `jun_ready`, `jun_snagged` | grin, sheepish |
| jun | zh-CN | Tingting (browser preview) | 抢半拍，认栽时收声 | `jun_ready`, `jun_snagged` | grin, sheepish |

| Locale / line key | Speaker → addressee | Intent and delivery | Expression | Approved take / duration | Subtitle check |
|---|---|---|---|---|---|
| en / `dialogue.line.jun_ready` | Jun → Mei | Dares Mei to race, checks her reaction | grin | Fill after in-scene audition | Same locale key |

For browser TTS, use `makeDialogueVoice({ casting })` and expose a voice toggle.
Available speech voices vary by device. For fixed production takes, give the host's
voice tool the exact locale string, a locked voice ID and separate direction.
Audition the same character in several moods, then listen to the exchange with the
game's effects and music. Export one approved take per line to
`game/assets/voice/<locale>/<line-id>.ogg` or another supported audio format.
Record provider, voice ID, duration, usage rights and asset provenance. Regenerate
the take when its localized text changes.

Load approved files with `clips: { [locale]: { [lineKey]: 'assets/voice/…' } }`.
Playback prefers the clip and can fall back to browser TTS. The anchored subtitle
displays the same locale string when voice is muted or unavailable. Advancing,
skipping, changing locale or replacing the scene stops its speech.

## Verify the scene

- Compile with `--check` and replay both sides of every condition. Check each ending
  and recovery branch through the browser's controls and the headless environment.
  Restore a snapshot before a choice and compare state on each step.
- In each locale, check subtitle pace, expressions, clip-to-line match, layout and
  click targets. Try muted, voiced and skipping. Check that the action remains
  reachable when speech is hidden.
- Ask a reviewer what each person wanted and what changed in the world. If the
  answer depends on an explanation in the dialogue, revise the staging and acting.

In the source checkout, the dock fixture `harness/cli/test/fixtures/dialogue-dock/` and
`harness/cli/test/dialogue.test.mjs` exercise the compiled script, H2's display
and the same trace in the browser and headless runner.
