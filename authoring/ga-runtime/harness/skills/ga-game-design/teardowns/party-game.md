# Local party play · Worked rounds

In [Parcel Chutes and Awning Catch](../genres/party-game.md), friends join a marked seat, take one visible action, see the shared object settle and can rematch from the result. The first recipe asks players to predict simultaneous choices. The second gives each new player the previous player's visible setup. Use `party-game@1` as the authored source for both. The replays below give expected results for version 1, with test fixtures that pin the offers and target. They describe paper play.

## Frozen fields for template authors

| Layer | Fields and values |
| --- | --- |
| Episode | `seed`, `scenario`, `seatCount`, ordered `seatIds` (`s1`…`s4`), `round.number`, `completedRounds`, `scores[seatId]`, `lastResolution`, `outcomes[seatId]`. Round and turn numbers are one-based. Seat IDs stay stable for a match. Derive bot decisions independently from scenario randomness and key them by seat and window's logical turn so reopening a window does not advance a bot stream. |
| Rules mode | `env.version: 2`. Parcel Chutes uses `env.seats.mode: "simultaneous"` and one `step({moves: {...}})` per round. Awning Catch uses `"turn"`, `active(S)` and one `step({seat, action})` per turn. Mode is set by each runtime's manifest. If one template offers both recipes, materialize separate manifests with the same local UI contract. Changing `scenario` on reset cannot change the mode. |
| Round state | Chutes `round.brassLane: left/centre/right`, four rounds, all seats active until match end. Awning `round.target: 3/4`, `round.position: 0..target-1`, `turnInRound: 1..N`, `activeSeat`, `starterSeat`, `N` rounds. `lastResolution` captures the prior action(s), lane crowd sizes or reel marks, per-seat score delta and cause before any reset of the object. |
| Action IDs | Chutes `send-left`, `send-centre`, `send-right`, `wait`. Awning `pull-one`, `pull-two`, `wait`. `wait` is the single idle and legal for each active seat. Keep action IDs stable across locale, device and skin. Start, handoff receipt, Continue, join and rematch are local controls outside the rules action list. |
| Local session | Roster entries carry `seatId`, `controller` (human binding or bot), `ready` and a queued replacement if present. Stages are `lobby`, `handoff`, `open`, `round-result` and `match-result`. One unseen `windowId` identifies each new input window. The buffer is keyed by `windowId` and `seatId`. Roster changes apply atomically at a round boundary after confirmations. Rejected or canceled changes keep the old binding. |
| Deadline | Each open window lasts 8,000 ms of local, monotonic decision time. Accept edges in `[openedAt, deadline)` and reject the rest. At expiry, add `wait` for the missing seats and resolve once. Ignore stale timers and repeated actions after the window has closed. Stop counting during the result and handoff. A passable controller needs receipt or host resume before the next turn clock starts. Rules replay the resulting actions, including synthesized waits, without consulting elapsed time or animation frames. |
| Projection | Shared public state includes local phase, scores, display-active seats, `inputOpen`, `completedRounds` and revealed `lastResolution`. Show the brass lane only when that round opens. A `ready` marker and countdown belong to the local presentation. Use `observe(S, seat)` and `legal(S, seat)` as the policy boundary at each rules decision. Build the shared projection explicitly and expose it to `window.__GA__.state()` for witness checks. This repo's raw kernel `state()` clones the entire rules state. Mount the v2 `window.__GA__.env` methods for parity and keep raw host snapshot/restore and hash intact. |
| Restore and rematch | Rules snapshots restore rules state and result exactly. On successful restore clear local pending moves and held input, invalidate the old `windowId` and reopen the restored decision with a new deadline if applicable. Keep the roster for the same seat set and reconfirm it if the set changes. A rematch resets scores and all claims in flight, then uses either the same seed by explicit choice or a new seed. The last confirmed roster can be prefilled for the next confirmation. |
| Finish | Natural match end is `terminated: true`, `truncated: false`, `reason: "game_over"`. Use `env.seatStatus` and `verify` for each seat. `success` means a unique top score, `score` is that seat's points, and a tie at the top gives those seats `draw`. The default terminal reward is +1 / 0 / −1 for won / draw / lost. Show the latest point delta at the object even if the policy gets only the default terminal reward. |

The [API](../../../kits/schemas/game-api.md#browser-replay-and-environment-v2) defines the runtime contract. In the [live runtime](../../../agent-api/js/env-runtime.mjs), a simultaneous step requires precisely one move for every active seat and validates the full envelope before dispatch. An out-of-turn seat fails before dispatch as well. The local buffer handles waiting and supplies legal `wait` actions on expiry. Policy prompts and public replay data must use the projections. Developer tools and bare host snapshots can expose internal data on a single shared machine. Keep those out of the ordinary control and spectator paths.

## Paper replay A · same frame, missing input and draw

Fixture `chutes-2`, seed `17`, two humans. Confirm both bindings and open. Pin the brass sequence to `centre, left, right, centre`. Score tuples use `(s1, s2)`. Times are from the opening of each window. `C`, `L` and `R` below stand for the corresponding `send-*` action.

| Window | Input and waiting | Public payoff and score |
| --- | --- | --- |
| 1 | `s1:C` and `s2:L` at `1200 ms` in the same render frame. After the first action the seat's marker closes and scores stay `(0,0)`. Only when the second is accepted do we send `{moves:{s1:"send-centre",s2:"send-left"}}`. | Show both routes, `+2,+1`, scores `(2,1)`, `completedRounds = 1`. Repeat with the actual gesture order reversed and with an extra redraw between gestures. Compare the settled projections and rules hash. |
| 2 | `s1:R` at `1000 ms`. `s2` stays absent. Before `8000 ms`, show only the ready marker and wait for the second seat. At `8000 ms` fill `s2:wait`, reject a `s2:L` edge stamped exactly at the deadline, and commit the complete batch. | Show `+1,0`, scores `(3,1)`, `completedRounds = 2`. The missed seat can still play the following round. A queued bot takeover can apply at this boundary if confirmed. |
| 3 | Both select `R`, each once. Ignore a second edge for `s1` in that same window. | The brass chute jams, `+0,+0`, scores `(3,1)`, `completedRounds = 3`. |
| 4 | `s1:wait`, `s2:C`. | `+0,+2`, scores `(3,3)`. Both draw. From the same state, substitute `s1:L` and obtain `(4,3)`, `s1` won and `s2` lost. |

Use Continue between rounds. With `centre` brass, `C,L,L` scores `(2,0,0)` for three seats. `C,C,L,R` scores `(0,0,1,1)` for four. From prior scores `(0,0,2,2)`, that final four-seat settlement gives `(0,0,3,3)` with two draws and two losses. A restore from the start of round 2 while a choice is pending reopens round 2, clears the neutral ready badges and still shows `(2,1)`. Submitting the same valid batch after restore reproduces the same resolved state.

## Paper replay B · two-seat exchange and pass

Fixture `awning-2`, seed `17`, target `3`. Players X and Y trade seats across two matches. X pulls one when opening a round and otherwise leaves the turn idle until the deadline. Y always pulls two. In each match the order is `s1,s2` in round 1 and `s2,s1` in round 2. Hand over the controller after each first turn. The next player confirms receiving it to start the clock, or the host resumes it if that player is absent.

| Match | Round 1 | Round 2 | Final by seat |
| --- | --- | --- | --- |
| X in `s1`, Y in `s2` | X pulls `0→1`, Y pulls `1→3`; Y earns `+2` and the reel drops to `0`. | Y pulls `0→2`, X times out. Position stays at `2` until the round ends. | `(0,2)`; `s1` lost, `s2` won. |
| Y in `s1`, X in `s2` | Y pulls `0→2`, X times out. Position stays at `2` until the round ends. | X pulls `0→1`, Y pulls `1→3`; Y earns `+2` and the reel drops to `0`. | `(2,0)`; `s1` won, `s2` lost. |

During the first handoff, try an early pull from Y. The open window for Y does not exist yet, and position and score stay put. Send the wrong seat to the raw runner during X's active turn and expect a wrong-seat rejection and unchanged hash. After the valid receipt, Y sees the continued reel position and can pull normally. For the overshoot control case, `pull-two` from position `2` toward target `3` yields `−1` and position `0`. For a draw, choose `wait` on every turn and verify `(0,0)` and empty final masks. This seat swap checks one paired script. Estimate first-seat advantage across held-out seeds and rotations separately.

## Negative cases and live acceptance

| Probe | Expected rejection and recovery |
| --- | --- |
| Start while a claimed seat has an unconfirmed control | No input window. Surface the seat condition. Confirm a distinct binding or release the claim and confirm a bot. Two seats cannot bind the same active control in a simultaneous window. |
| Unknown seat, wrong turn, bad action or partial/extra `moves` keys | Reject before changing score, window progress or rules state. A later complete legal submission can still resolve. Confirm inactive seats have empty masks, including after match end. |
| Repeat, late action, stale window or click across a rematch | A held key or stale timer never accepts a new action. Compare the committed choice, rules hash and settlement count. Release and press again in the new window. |
| Pending choice / future offer changed behind the view | With the same ready markers, vary a pending lane in the local buffer and compare the entire shared view, public captions, controls, focus and audible cues. Independently vary a private future offer or RNG state through `counterfactual`, compare observations, legal masks and active seats, and check public `state()` and replay payloads separately. After an authorized reveal, assert that the visible event changes exactly when the rule does. |
| Join or swap during a match | Queue at the boundary. In replay A, claim a bot seat after round 1 opens, wait for round 1 settlement and confirm the new binding. Repeat with two humans swapping after round 2. Seat IDs, scores and resolved history stay attached to the seat. The old controller cannot act for that seat after the next window opens. |
| All humans leave or return | Let the open round settle using timeouts, then hold at the next boundary. Confirm a human binding and Continue from there. Verify the resulting roster and scores, then rematch from the result and verify that the score starts at zero. |

Declare `inputWitness.version: 2`. For Chutes, follow actual lobby controls to Start, wait for public readiness such as `state().inputOpen === true`, then emit one `joint` event with at least two real key or click gestures whose `seat` values differ. Expect `state().completedRounds === 1` or the exact newly revealed score, and test the reverse input order. The [dispatcher](../../../cli/lib/suites.mjs) sends the gestures serially. Its evidence is same-window batching through live controls. Check genuine overlapping keyboard or touch input separately. For Awning, use ordered v2 gestures with a `when` guard on public `activeSeat` and `inputOpen`, follow actual receipt controls if needed, and expect the new public `lastResolution` score delta. The guard on each event checks the handoff in normal play. Runtime parity, browser input and group legibility remain **待验证 (browser)** until a template provides those paths.

## Joining, cues and rematches

- The host confirms the local roster before starting the round with a distinct cue. Late arrivals can claim a seat at the next round boundary.

- Prompt the immediate decision. Mark seat claims in the lobby, place an action verb on the playable object when it opens, then signal a wait or handover after accepting input.

- Fill vacant seats with bots and keep scores visible. Award points for capacity or exact travel, then let players go from the result to seat confirmation for a rematch.

For the eventual slice review, pick a playable comparison and record its platform, version, licence and the segments for join, short instruction, payoff and rematch. Have a newcomer join without coaching and see whether they can predict a settled move and begin another match. Review the four opening views, a mid-play frame and results in the shipped layouts and locales. **待验证 (browser)**.
