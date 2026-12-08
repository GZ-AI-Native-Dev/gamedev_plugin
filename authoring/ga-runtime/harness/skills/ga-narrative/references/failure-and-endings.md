# Readable failure and earned endings

## Show why the situation turned

In a Game-Anything game the misconception is supposed to lose. That moment is the most
valuable one in the session, so the narrative's job is to make the loss **legible, fair and
cheap**, and to point at the lever. Jesper Juul's *the study of failure in games* (the academic publisher 2013) examines
why players choose activities in which they fail and how failing makes them rethink their
approach (summary from memory, unverified against the text). After a failed run, check
what happened and select a short authored event that responds to that attempt. Advance the
characters’ story so returning feels like part of the run.

### The three layers of a failure

| When | What | Budget |
|---|---|---|
| **At the moment** (within ~1 s) | the world shows the cause: the empty till, the red ledger card; a bark from someone affected | world signal + ≤ 16-character bark |
| **Right after** | the consequence line: what happened → why (the rule in world words) → the lever | ≤ 40 Chinese characters / ≤ 25 English words |
| **At the end of the beat or game** | a recap of the two or three decisive moments, each with the state values that caused it and a link to replay from before it if possible | ≤ 3 lines, each ≤ 40 characters |

### Templates

- Event: 「〈谁〉〈发生了什么〉。〈原因：规则的世界说法〉。」
  「陈掌柜的布庄关门了，那笔贷款只收回四成。他给的利息高，是因为风险高。」
- Threshold: 「〈征兆〉——〈还剩多少〉。」 「门外排到街角了——金库只够付四个人。」
- Recap line: 「第 4 天：放出 3 笔贷款，金库剩 6 枚 → 第 5 天早上付不出钱。」

### Rules

- **The world explains, the narrator does not lecture.** A character who was affected says it;
  the ledger shows it; the explanation is one line.
- **Name the lever the player controls**, never fate, bad luck or "the market".
- **No shame.** No "Wrong!", no laughing, no mocking sound; a character who took the shortcut may change what they do next.
- **Separate luck from error.** If randomness contributed, say so ("the last shipment came late, and the
  vault was already thin"). Do not claim the rule caused a loss it did not; the recap reads the
  actual state, not a script.
- **Retry is part of the fiction** where it fits (a new morning, a new season, a new branch),
  with one character line acknowledging the last attempt.
- **Never auto-dismiss the recap.** The player closes it.

## Endings computed from choices

### Track the right variables

From day one, record in state (rules layer, deterministic) the variables the ending will read:

| Kind | Examples | Why |
|---|---|---|
| Rule adherence | count of `K1:follow` vs `K1:violate` actions; worst reserve ratio reached | the ending reflects how the player *played*, not where they ended |
| Key decisions | paid during the run vs closed doors; borrowed from the central bank | named moments the epilogue can quote |
| People | who was helped, who was refused, who defaulted | faces for the epilogue |
| Outcome | won / lost, margin | the headline |

Use recorded values to decide which epilogue lines are eligible, then choose the line that best
reflects the player's current outcome. This lets the same ending cover several routes through play.

### Ending matrix

Write a small matrix of outcome × how it was achieved, for example:

| | Mostly followed the rules | Mostly acted out the misconception |
|---|---|---|
| **Won** | earned ending: the town credits specific choices | lucky ending: survived, but the epilogue names the risks that did not fire ("the spare lift never broke") |
| **Lost** | honourable loss: names the one decision that tipped it, invites retry | costly ending: shows the choice and what it cost in the world |

Then an **epilogue list**: one short line per tracked variable, each chosen from 2–3 variants by
threshold, so two players who did different things read different endings:

```
老周：拿到了每一分钱，现在逢人就说你的好。        (paid all depositors during the run)
陈掌柜的布庄：贷款没还上，铺子盘给了别人。          (a high-rate loan defaulted)
金库：最薄的一天只剩 4 枚，那一天差点关门。          (minimum vault, day)
```

### Rules for endings

- The ending **never contradicts the play**: no "you were a wise banker" after a lucky win built
  on violations; no "disaster" text for a loss by one unlucky draw after careful play.
- **No single last choice decides everything**; final choices may colour, not override.
- **Quote the player's actual numbers and names**, read from state.
- **Close the knowledge loop**: the last screen states the rules learned in one line each, in
  world words, and the end note says where the world simplified reality
  (`accuracy-and-culture.md`).
- **Offer a replay hook**: a different role, a harder town, or "try the other path".

## Sources

- Jesper Juul, *the study of failure in games: An Essay on the Pain of Playing Video Games*, the academic publisher,
  2013 (book; general argument, chapter not cited).
- Chinese example lines are illustrative, written for this skill.
