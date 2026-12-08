# Cast and dialogue kit

| Template | Line set | Cast around the player's work |
| --- | --- | --- |
| Room management | [Corner Bakery](room-management.json) | Nell the baker, Mia with the first ticket, Ben in a hurry |
| Card roguelite | [Trail Rescue](card-roguelite.json) | Mara scouting ahead, Kit with the rope, Sol with the lantern |
| Builder sandbox | [Light the Park](builder-sandbox.json) | Jo at the wire reel, Bea by the lamp, Len minding the spares |

Start with the person whose work the player does, the person who feels the result, and someone
with a good reason to take a shortcut. Give each a prop, something they want today and a way of
speaking you can hear with the nameplate covered. When re-theming, pick the people and props
again. A bike workshop needs characters who care about its jobs and can see its mistakes.
The three packs here are written for the default settings shown above.

## Put the lines into the game

1. Merge `kit.locales[lang]` into the theme's `locales[lang]` for `en` and `zh-CN`. The
   [template materializer](../../../kits/genre-templates/build.mjs) merges that object with shared
   copy to make `game/i18n/<lang>.json`. Check for key collisions before merging. Keep `cast`,
   `barks`, `hud` and `exchange` in a view-side cue table. Names are locale keys too. Resolve
   them through the active locale each time the scene redraws.
2. In `game/shell.js`, use the kernel's `step` notification to read the finished transition.
   The templates publish the final event as `S.notice` and as the single entry in `S.events`.
   Use `kit.hud[S.notice]` when present, with `kit.hud.opening` for the reset state. Feed the
   selected flat key to the existing `t(key, values)` at draw time. Keep current notice text as
   the fallback. Leave the first-action confirmation, accessible controls and terminal summary
   in place. Snapshot any needed pre-step facts on reset/restore and refresh the snapshot after
   every step, including timer-driven `wait`. See the parameter notes below.
3. In `game/scene.js`, resolve each `speaker` and `to` via `kit.cast[id].actor`. A turn's `line`
   is a flat locale key. Anchor the portrait bubble to the speaker's projected head and have
   the other person look or react. Keep one bubble open and the world controls active. Allow
   the player to skip a turn and resolve the current line key again on a language switch.
   Use these line sets as view data. The existing world action takes the turn and applies the
   cost. The subtitle controls neither take turns nor add policy observations.

The [life kit](../../ga-build/kit/life/README.md) accepts turns with `key`, `speaker` and `to`.
Pass `line` as `key` and the two projected actor IDs as `speaker` and `to`. Queue the opening
pair together so the speech witness sees the exchange. Give player-paced controls localized
labels such as `life.skip` (“Skip dialogue” / “跳过对话”) and `dialogue.next`
(“Next line” / “下一句”). If barks disappear on a timer, apply the
[reading budget](../SKILL.md#6-words-on-screen) to the active locale.

The room template already projects `crew`, `guest-0`, `guest-1` and `guest-2`. Keep the
existing guest-name list for order lookup, including June in slot 2. Use the cast keys for
portraits and Nell's nameplate. Point the reciprocal opening at `guest-1` and `crew`, with
their actual addressee IDs on the two bubbles. The card and builder templates need visible cast
for their declared actor IDs. Start with Kit at the existing crew position and place Mara and
Sol on the same trail. Put Jo, Bea and Len beside their props outside the piece controls. Use
the [visible cast and speech contract](../../../kits/schemas/game-api.md#visible-cast-and-staging)
when wiring their projection. Speak only while the character is visible and the line fits.

## Pick the bark for the moment

| Mood | Success | Failure | Waiting | Danger |
| --- | --- | --- | --- | --- |
| Dry | Brief acknowledgment or the next job | Checks the object or incident | Keeps a hand on the work | Names one thing to check now |
| Warm | Notices who benefits | Offers practical help | Checks in with someone | Keeps someone close or warns them |
| Brisk | Gets people moving | Owns the bad call | Tries to hurry an exchange | Gets the warning out in one breath |

`kit.barks[mood]` gives the speaker and four line keys. Choose by what the speaker can see
and what matters to them. A specific exchange reply takes the speech slot ahead of a stock
bark. Urgent feedback can interrupt waiting chatter. On consecutive repeats, let the world
reaction stand on its own or use another eligible speaker; keep a short cooldown in the view.
Keep critical warnings visible independently of speech. Waiting is a lull before a decision
or between rounds. A `wait` action can spend time, take a hit or start a new job, so use the
event it actually produced.

| Setting | When the barks fit |
| --- | --- |
| Bakery | Success on `ticketDone`, matched to the guest who was served. Nell's success line fits when another ticket is up. Use the missed guest's failure after `roundLate`, or Nell's ticket check after `wrongStation`. Wait while the active ticket stays put. Danger fits when the clock is low and that guest is still in line. |
| Trail | Success as the crew clears a hazard (`fightWon`). Failure on `fightLost` or a costly `hit`. Mara admits going too soon only when that is what the scene showed. Wait on the route or reward screen. Use danger when the next displayed hazard warrants the line, with body and prop cues to match. |
| Park | Success when the lamp lights (`networkLive`). Failure on `notConnected`, `tooWeak`, `overBudget` or `crewMovedOn` while the lamp stays dark. Wait while the player weighs pieces. Match danger to a reachable red joint, a dark bend, or visible low remaining budget, depending on the speaker. |

## Play the short exchanges

Play the two opening lines in order, with the second person answering a request beside its
prop. Run one world action and use at most one `exchange.replies[S.notice]` line when the
scene matches the opening below. The branches meet when the player is back at the same kind
of decision with the actual order, trail or route state intact. Keep hurrying, waiting and
reciprocal speech out of the action mask. If a later game makes a spoken promise matter,
carry that commitment with the action that made it and check it at the next scene.

| Setting and cue | Practiced move | Tempting move and recovery |
| --- | --- | --- |
| Bakery. At `turn === 0`, Ben sees the hot oven and wants to start there. Nell points to the bowl. | `station-0` emits `workDone`. Show the dough and let Nell reply. The oven is next. | `station-1` emits `wrongStation`. The ticket stays and the clock drops. Let Ben concede when he sees the bowl. The mixer is still available. |
| Trail. At `turn === 0`, Mara wants to cross before dark. Kit holds out the rope against the opening gust. | `card-0` emits `countered`. Show the line take the strain before Mara speaks. The crew faces the next hazard. | `card-1` emits `hit`. Show the stumble before Mara agrees to follow Kit. The next card still answers the current hazard. |
| Park. After the opening `place-1-0`, Len offers a piece of regular wire at the red middle joint. Jo points to the mark. | `place-1-1` emits `placed`. Show the heavy wire at the joint before Len answers. Keep building toward Test. | `place-1-0` emits `weakPlaced`. Mark the weak joint before Len offers to fetch heavy wire. The player can undo and try again or test the route. |

For the bakery and trail replies, use only those first moves. For the park reply, match the
second move and the middle row. Other placements can emit the same notices where these lines
would make no sense. The park models a marked stretch at its own tolerance. Let the actual
test light the lamp or keep it dark. A marked joint alone does not determine the whole result.

### HUD banner

Say what is happening with a familiar person or object and a present action or visible result.
“The park lamp lights up.” / “园路上的灯亮了。” can accompany the glow. “The wire stops before
the lamp.” / “电线还没接到灯上。” points to the gap on an early test. Keep the active goal and
warning legible when the banner changes. Never narrate a possible result as an observed one.

Pass `{name}` from `locale.names` using the current guest at the bakery opening and the
**pre-step** guest for `workDone` and `ticketDone`. A completed order advances `S.guest`, and a
round rollover can reset it to zero. The park's `overBudget` line uses the cost of the finished
attempt from `S.lastGrade.cost` and that job's `S.budget`. A final transition can overwrite an
earlier notice within the same turn. Use the published result for the banner and show terminal
outcome copy from the actual game status.

After wiring the kit, try these exchanges at `?seed=1&lang=en` and `?seed=1&lang=zh-CN`,
then follow the [writer's review](../references/checklist.md#narrative-designer--writer-pass).
