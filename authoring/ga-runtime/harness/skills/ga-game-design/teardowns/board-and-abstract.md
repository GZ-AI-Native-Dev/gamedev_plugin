# Board and abstract games — Commit where the consequence is visible

[Genre card](../genres/board-and-abstract.md) · Original rule specification `board-and-abstract@1.0.0`

Both matches use two seats, `A` and `B`. They alternate after each accepted placement. The default opener is `A`. An ordinary rematch resets the board and alternates the opener. A replay uses the recorded opener, scenario and seed. The sections below specify the starting scenarios, handoff and natural endings. Use these rules when implementing the two matches.

## Hinge Lights — Read, turn, connect

**Hook.** “I can turn a tile by placing the next one.” A capped edge shuts one seam and can turn a neighbor. The opening shows a warm workbench with the north–south and west–east rails traced into the wood. The moment to watch is a hand pausing over the last cap as the two possible light paths diverge.

| Contract | Frozen behavior |
|---|---|
| State | A 4×4 `board` in row-major order, columns `a`–`d` left to right and rows `1`–`4` top to bottom. Each entry is `null` or its sole capped side, one of `n`, `e`, `s`, `w`. Reset to 16 empty cells. Each tile is neutral and its other three ports are open. Store `startSeat`, `activeSeat`, `ply` (accepted placements, initially 0), `endCause`, `winner` and the last accepted public events. `endCause` and `winner` start at `null`. |
| Action | `place-<cell>-<cap>` (type `place`), e.g. `place-a4-e`. The active seat can choose any cap at any empty cell. A cap pointing off the board is legal. There is one tile per cell, inexhaustible supply and no pass. |
| Commit | Set the new tile's cap. If the orthogonal neighbor in that cap's direction already has a tile, rotate its cap once, clockwise `n → e → s → w → n`. That turn stops at the neighbor. Increase `ply` once. Evaluate both axes on the resulting board, then hand off only if play continues. |
| Connectivity | A seam joins two orthogonally adjacent tiles only if both facing ports are open. A perimeter rail joins its edge tiles where their outward ports are open. Trace A from north to south and B from west to east through the board seams. The other rails cannot act as shortcuts. The two paths may share tiles. For a reproducible display path, use shortest paths, queue entry cells in left-to-right order for A and top-to-bottom order for B, and visit neighbors in `n, e, s, w` order. |
| Ending | Exactly one connection wins for that axis's seat, even on the other seat's turn (`endCause: connected`). Two connections on the same commit draw (`double_connection`). If neither connects and the 16th tile is down, draw (`full_board`). Check both connections before checking capacity. Set `activeSeat` to `null` on every ending. |
| Visibility | Everybody sees the caps, both axes, the seat to move, the accepted placement and any rotated neighbor. The preview can compute both paths from public state. No draw or private rule data affects this sample. |

**Rhythm.** One move at a time with room to think. Open with an unopposed rail extension. After the reply, point to the hinge that can change two seams. The first commitment shows the tile seat visibly. Later, show both projected rail paths before a decisive commitment so the other player can call the danger. Light the winner's path through the actual ports, then leave its two rails lit and both seats' outcomes readable. If both axes connect, hold both patterns. A full-board draw highlights two distinct gaps at the partial paths when there are legible gaps, with both unfinished rails still visible.

**Rule IDs.** `HL1` = placement and one neighbor turn. `HL2` = reciprocal seam and rail ports. `HL3` = priority of the two path checks over capacity. These describe a fictional electrical test board with binary connectivity.

## Last Weigh — Commit, refill, close

**Hook.** “A heavy weight can ruin an order you were about to win.” Two sellers lean over a market counter with three shallow scales. Watch the pointer pass the quota notch and the seal fail while the other seller keeps the weight that would have fit.

| Contract | Frozen behavior |
|---|---|
| State | Three fixed `orders` in row order `r1`, `r2`, `r3`, quotas `3`, `4`, `5`, each with two initially empty bays. A filled bay records `{seat, weight}`. Per seat, store two fixed hand slots numbered `1` and `2`, with `null` for an empty slot. The private bag is a sequence over the multiset `[1,1,2,2,2,2,3,3]`. Also store `startSeat`, `activeSeat`, `ply`, `endCause`, `winner` and the last accepted public events. Public scores and order status are derived from filled bays. |
| Deal | Use the shared seeded RNG for Fisher–Yates, starting with the listed multiset and swapping indices `i = 7…1` with a uniform integer from `0…i`. Draw from index 0 forward. Deal slot `1` to opener then other seat, then slot `2` in the same order. Record the seed and opener in the host replay. The vectors below use a preset bag order for a rule probe. |
| Action | `pack-<slot>-<row>` (type `pack`), e.g. `pack-1-r2`. The active seat can use any occupied slot on any order with a vacancy; fill the lowest empty bay. Either seat can fill both bays of an order. An over- or under-weight close is legal. There is no pass. |
| Commit | Reveal the placed weight and contributor. Vacate that hand slot and increase `ply`. Close the order immediately if both bays are full. If this is the sixth placement, end the match before any refill or handoff. Otherwise, draw into the vacated slot if the bag has a piece, then hand off. An empty bag leaves the slot empty and play continues. The starting supply guarantees another weight for each seat's three turns. |
| Scoring | A row with two pieces and sum equal to quota credits each weight's value to its contributor. If the sum misses, both get zero. The first piece alone earns zero. Sum credits across closed rows for `scoreBySeat`; two pieces from the same seat both count. At six placements, `endCause` is `all_orders_closed`; the higher total wins, tied totals draw, and `activeSeat` becomes `null`. |
| Public view | Quotas, occupied bays with weight and contributor, `scoreBySeat`, both hand counts, bag count, start/active seat, `ply`, ending, and public events from accepted moves. A shared spectator sees only this projection. |
| Seat view | Add only the viewer's own two hand slots. Project refill as a public count change and deliver its face to the recipient alone. Keep undealt order, opposing faces, seed, RNG, and host snapshot/hash within trusted replay or evaluation. Unspent weights stay private after settlement. |

**Rhythm.** Start with a choice between opening an order and keeping a useful weight in reserve. Every move follows the same short cadence: seat the weight, show the new remainder or seal, tuck a private replacement into the sleeve, light the next seat's arrow. The bag going empty changes the cadence to one dry placement per seat. At the sixth placement, close the last scale and then stamp `r1`, `r2`, `r3` in that order. Put each credited weight under its seat symbol, mark misses with an outlined zero seal, and keep the totals and end verdict on the board. Skipping the count shows the complete settled ledger. Counting reads the same credits as the score, so replaying the ceremony leaves the result intact.

**Rule IDs.** `LW1` = commit and reveal before refill. `LW2` = exact quota and contributor credits. `LW3` = stop on six placements regardless of bag count. These are fictional market orders with integer weights and no measurement error.

## Handoff and environment

- **Action rights.** Only the active seat gets legal placement IDs. An inactive or finished seat has an empty legal list. Reject an invalid commit before mutation. `startSeat` and `ply` determine whose placement comes next, so a preview, rejection, animation or seat-cover tap cannot advance the game. Emit `placed` first and then any `rotated` or `order_closed` event, followed by the public refill count change when relevant. Events describe committed state. The end fields and per-seat outcome use the same terminal decision.
- **API wiring.** Use the [Game API](../../../kits/schemas/game-api.md#browser-replay-and-environment-v2), with `env.version: 2`, `seats.mode: turn` and stable `A`/`B` IDs. Declare the placement IDs in `actionSpace` and return only currently legal placements from the environment view. Keep the browser's required legacy `idle: true` action as a wait that does not place, draw, rotate seats or increment `ply`. The live kernel counts steps in `turn`, so use `ply` or an explicit active seat for rules. Test the adapter with the browser suites before shipping. Map natural endings to `terminated: true`, `truncated: false`, `reason: game_over`, and `won` / `lost` / `draw` per seat. Derive terminal rewards as `+1` / `−1` / `0` with zero on nonterminal moves. The verifier ties seat outcome to the paths or score ledger. Use a finite verifier score, e.g. `1` for a connection win or the seat's settled weight score.
- **Private projection.** Compare each seat's observation, legal IDs and active seats after swapping two different undealt weights, when available. Swap opposing hand values with undealt values while preserving the public facts and mark the non-owning seat in `privateTo`. A same-device cover requires the old seat's faces, previews and accessibility labels to disappear before the other seat sees theirs. The local cover assumes cooperative players. An adversarial remote session requires a host that sends only the seat's projection. The harness's raw `state()`, snapshots, step replies and hashes belong to trusted tooling. Deliver each step reply's seat observation only to its intended seat.
- **Public projection.** A Hinge Lights counterfactual can vary the unused kernel RNG state while holding the board and all gameplay fields fixed. It tests that the projection excludes host internals without inventing hidden rules. Hinge Lights seat-swap replay rotates the 4×4 board and all caps 90° clockwise, swaps `A` and `B` and swaps the opener. Last Weigh swaps contributor labels and the opener, keeping the draw sequence and seat-relative slot decisions in the same order.
- **Play feel recipe.** Target a visible selection or refusal within 100 ms. Use a shallow lift and hard contact for placements, with a directional notch change for rotations. Place 44 × 44 CSS px touch regions around the actual cap or bay at phone size. Near a target, show the single candidate before snapping and keep the footprint with the selected piece. An occupied cell, full order or ambiguous gutter produces a local stop mark. Keep turn, last change and result understandable by outline, shape and position in addition to hue and sound. These are checkpoints for the playable slice.

## Paper replays

`prefix` uses the default opener `A`. `moves` is a complete sequence with alternating seats. A branch applies its final action to the same saved prefix. The labels describe expected transitions from this spec.

```json
{
  "version": "board-and-abstract@1.0.0",
  "hingeLights": {
    "prefix": ["place-a1-w", "place-d4-s", "place-a2-e", "place-c4-s", "place-a3-e", "place-b4-s"],
    "invalid": "place-a1-e",
    "branches": [
      {"action": "place-a4-e", "endCause": "connected", "winner": "A"},
      {"action": "place-a4-s", "endCause": "connected", "winner": "B"}
    ],
    "edges": [
      {"moves": ["place-a1-s", "place-d4-n", "place-a2-e", "place-c4-n", "place-a3-e", "place-d3-e", "place-a4-w", "place-b1-w"], "endCause": "connected", "winner": "A"},
      {"moves": ["place-c2-s", "place-c1-e", "place-d4-e", "place-a1-s", "place-c3-w", "place-b3-w", "place-d1-w", "place-a2-e", "place-d2-n", "place-b2-w", "place-d3-e", "place-b1-e"], "endCause": "double_connection", "winner": null},
      {"moves": ["place-c1-w", "place-c2-w", "place-d4-s", "place-b4-e", "place-a2-w", "place-a1-w", "place-d1-s", "place-a3-n", "place-d3-s", "place-a4-n", "place-c3-s", "place-b2-w", "place-d2-n", "place-b3-s", "place-b1-w", "place-c4-n"], "endCause": "full_board", "winner": null}
    ]
  },
  "lastWeigh": {
    "bag": [1, 2, 2, 3, 1, 3, 2, 2],
    "prefix": ["pack-1-r1", "pack-1-r1", "pack-2-r2", "pack-1-r3", "pack-2-r2"],
    "invalid": "pack-1-r2",
    "branches": [
      {"action": "pack-1-r3", "endCause": "all_orders_closed", "winner": "B", "scoreBySeat": {"A": 5, "B": 7}},
      {"action": "pack-2-r3", "endCause": "all_orders_closed", "winner": "A", "scoreBySeat": {"A": 5, "B": 2}}
    ],
    "edges": [
      {"moves": ["pack-1-r1", "pack-2-r2", "pack-1-r1", "pack-1-r3", "pack-1-r2", "pack-1-r3"], "endCause": "all_orders_closed", "winner": null, "scoreBySeat": {"A": 0, "B": 0}}
    ]
  }
}
```

**Read the prefixes.** Hinge Lights has caps `a1:w a2:e a3:e` up the left and `b4:s c4:s d4:s` across the bottom. A acts next at `ply: 6`. The east cap at `a4` turns `b4` from south to west and leaves the north–south path open. The south cap instead shuts A's last exit, since the other south-facing ports are already capped, and completes B's bottom row. The first edge case isolates the turn itself. B's `b1:w` turns `a1:s` to `a1:w` and lights A's full column. Hold the prefix fixed and suppress just that rotation in a rule probe. Play should continue with neither axis connected.

Last Weigh starts with A's slots `[1,2]`, B's `[2,3]`, and four bag pieces. After `ply: 4` the bag is empty and both seats still hold two weights. At `ply: 5`, `r1` is exact with A's `1` and B's `2`, `r2` is exact with two A weights of `2`, and `r3` holds B's `3` in its first bay. A has `[1,null]`, B has `[2,3]`, and the public total is `5–2`. B's `2` completes the row and adds `5` for B. B's `3` leaves an over-weight row and the `5–2` total stands. To probe `LW2`, raise only the last quota from `5` to `6` in the same fixture: the `2` branch then misses and the `3` branch earns six for B.

**Counterexample.** A mockup automatically redirects a drop on closed `r2` to the neighboring `r3` and completes the order. In the given prefix, the same gesture should keep `5–2`, `ply: 5`, B's hand and the last placed bay unchanged. Put the stop mark under the drop, leave B's rail active and let B intentionally choose `r3`. That one case distinguishes forgiving hit targets from a different strategic choice.

**Slice comparison.** Check whether a newcomer can point to the changed seam or last scale, identify the next seat without audio and explain who won with the board still visible. Repeat with both locale tables and reduced motion. Verify the two opposite outcomes, the seat-swapped trace and snapshot continuation in browser and runner. Check that a view can infer only what the game's public counts and its own hand allow.

Allow a small placement tolerance around each target, leave the last move marked, and tally one item at a time. Ground the comparison in the published game rules and check these choices in play.

## References

In Hinge Lights, the board marks the last cap and lights the connected path when it completes a win. Keep both marks on screen so a spectator can point to the move that settled the match.

Reference: Santorini’s immediate win after a move up to level three. [Classic English rulebook, `2017.02.05`, p. 1](https://cdn.shopify.com/s/files/1/0246/2190/8043/files/Santorini_-_Rulebook_-_Print_-_2017.02.05_WEB.pdf?v=1702056099#page=1). © 2016 Roxley Games, all rights reserved.

In Last Weigh, the placed weight is visible before any refill from the hidden bag. The result holds each row’s settled quota beside the seat’s total so a spectator can trace where the points came from.

Reference: Lost Cities’ visible commitment before a hidden refill and its scoring across separate expedition rows. [English rulebook, six-expedition edition, printing `691821-02-280618`, pp. 2–4](https://cdn.shopify.com/s/files/1/0104/6331/3977/files/691821_LC_Card_Game.pdf?v=1780594003#page=2). © 1999 and 2018 Franckh-Kosmos and © 2018 Thames & Kosmos, all rights reserved.
