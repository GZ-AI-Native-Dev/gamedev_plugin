# Party games and local short rounds

Put two to four seats around one work surface. Give each seat a visible object to operate, a reason to watch the other seats, and a quick way back from a result. Use simultaneous commitments when players should choose independently. Use a shared turn when the next player should react to what just happened.

| Design field | What to specify |
| --- | --- |
| Core verb and fantasy | Send a parcel through a sorting chute, or pull a courtyard theatre's awning into its catch. The other hands in the room change the outcome of each familiar motion. |
| Knowledge fit | Capacity and congestion decide the sorting game. Discrete travel and alignment decide the awning game. The rules below are original fictional specifications, `party-game@1`. Use a governing source if adapting a real process. |
| Screen and feel | Keep the whole work surface in one shot. Put the seat's symbol and control cue on its tool. Use a local lock or contact cue on acceptance, then stage the shared result at the place that caused it. The seat symbol, motion or pose carries the meaning in muted and reduced-motion modes. |
| First minute | The opener picks the seat count, claims a control and sees a short instruction at the live object. Aim for a purposeful play action within 30 seconds. Invite a second person to join after a round, then play through the next result and rematch. |
| Ask | Resolve expected device, seat count, whether people share controls, and whether simultaneous selections may be discussed aloud. Default to two seats, one shared display and one bot if a friend is absent. |
| Tension and ceremony | Give spectators an explicit prediction to shout. Show parcels bunching at the mouth of a contested chute or the catch snapping shut on an exact pull. Leave the score and cause visible through handoff and on the final result. |
| Playable trial | Play a complete match and a rematch from normal controls. Repeat with a vacant seat, a late join and reversed input order. Use the [worked cases and source notes](../teardowns/party-game.md). |
| Traps | A countdown that runs during seat selection, identical keys taking one person's input twice, a countdown or sound revealing an unrevealed choice, and scores people cannot attribute to what just happened. The learning trap is asking players to name a rule. Make them operate the object and see the consequence. |
| Scale and agent challenge | Start with one work surface and a complete short match. Make a second scenario change the current offer, likely conflict or setup value. Hold out scenario families and seeds. Test a projected-state policy against a legal random baseline, using matched seat rotations. Expand after a fresh group can tell who acts, why a point changed and how to run it back. |

## Common local loop

| Stage | What players do | How play moves on |
| --- | --- | --- |
| Take seats | Choose `N` from 2–4. Create `s1` through `sN` in order. Each person claims one free seat and confirms its distinct control. With a passable controller in turn mode, name the next seat and have it confirm receipt. |
| Open together | The local host opens after at least one human is ready and each seat is either human-ready or a confirmed bot. Mark every bot visibly. The host can release an unready claim and confirm bot replacement. The decision clock starts when the scene accepts inputs. |
| Play and lock | Map the real gesture to one seat and one choice for the open window. Accept the first valid edge per eligible seat. Release held controls before they can act again. Resolve immediately when all required choices arrive or at the deadline. |
| Handoff | A turn-mode player passes control after the visible score or object update. Between rounds, the local host can confirm queued joins, bot replacements or controller swaps before pressing Continue. The next round opens after all new bindings are confirmed or the proposal is canceled. |
| Result and rematch | Keep the top score, seat symbols and the decisive event on screen. A unique top seat wins. If several tie for top, those seats draw and seats beneath them lose. Rematch opens the seat-confirmation screen with the last roster prefilled, scores cleared and a fresh local input generation. Offer replay of the same seed separately from a new seed. |

Joining after the first input window opens queues a claim on a bot seat for the next round boundary. A seated human can queue Leave to put a bot in that seat, or two humans can request a swap there. Keep the current round's choices and owners until it settles. At the boundary, show the scores on the seats involved before confirmation. The score belongs to the seat, including when a bot replaces a human, a human replaces a bot, or two humans take over each other's controls. When a seat has queued Leave, skip receipt pauses for its remaining turns and give them the normal timeout. If every human leaves, hold the settled round on screen until someone confirms a human binding. Results remain available until a player chooses Rematch. On reset or a successful restore, discard local pending input and rebuild the window or boundary from the restored rules state. A mid-window restore starts that decision again with the full local allowance.

## Recipe A · Parcel Chutes

You work the back of an inland parcel depot. Push one parcel toward a chute. A brass shutter marks the chute worth two points, but any chute receiving two or more parcels jams and pays nobody. The other two chutes pay one point for a sole arrival. The top-down depot shows all three mouths in one strip, with each seat's marked trolley aimed at them. During the reveal, queued trolleys roll out together and a crowded mouth visibly buckles. The room can call which lane it thinks will clear.

| Rule | Contract |
| --- | --- |
| `P-CHUTE-1` Capacity | Four rounds. Each active seat commits `send-left`, `send-centre`, `send-right` or `wait` in the same eight-second window. A group of size one scores 2 in the brass chute or 1 elsewhere. A jam and `wait` score 0. Clear the chutes between rounds. |
| `P-CHUTE-2` Commitment | Lock the first valid choice locally. A raised, neutral seat marker confirms the tap without moving a trolley toward its target. Reveal after the complete batch resolves. At the deadline insert `wait` for every missing seat. |
| `P-CHUTE-3` Empty seat | A bot uses the current public offer only. For the baseline policy, draw once from the bot seed keyed by round and seat. Assign twice the weight to the brass chute as to either plain chute. Submit through the same local buffer and reveal bot choices with human choices. |

Use four offers generated from the episode seed and publish only the current one. The brass chute makes a tempting opening. If the room crowds it, the return match gives players a reason to try the safe flank or call someone else's bluff. At 4 seats the three mouths still fit in one strip, and a jam can leave an entire side visibly clear.

Opening cue **选一个槽口 / Pick a chute**. After lock, place **等其他席 / Waiting for other seats** by the neutral markers. Put the two-point tag on the brass shutter and the jam consequence directly on the stopped parcels.

## Recipe B · Awning Catch

You are the crew adjusting a courtyard theatre's awning between acts. Pull the communal cord one or two notches. The person who hits the catch exactly gets the applause, even if someone else did most of the pulling. A pull past the catch drops the cloth and costs a point. Frame the side-cut stage, toothed reel and catch together, with the active seat's emblem on the live handle. Let the room watch the last tooth approaching and shout for the short pull.

| Rule | Contract |
| --- | --- |
| `P-AWNING-1` Alignment | The seed selects one public target, 3 or 4, for the match. Position begins at 0 each round. `pull-one` and `pull-two` add 1 or 2. Below target, retain the new position and score 0. Exact scores +2, overshoot scores −1, and either returns position to 0 for the next turn. Scores may go below zero. `wait` consumes the turn and keeps position and score. |
| `P-AWNING-2` Turn order | Play `N` rounds of exactly `N` turns. Starting seat advances one slot clockwise each round, starting at `s1`. Each seat acts once per round. Clear the reel at every round boundary. A player has eight seconds once their turn opens, and a missing input becomes `wait`. A shared-controller receipt pause sits before that window. |
| `P-AWNING-3` Empty seat | A bot pulls exactly to the catch when it is one or two notches away, otherwise pulls one notch. It uses the same active-seat action set and the same feedback as a human. |

On passable controls, show **交给三号席 / Pass to Seat 3** at the inactive handle. The next player confirms receipt to start their decision clock. If a receipt never arrives, the host can resume the named player's clock so the turn can time out. With independent controls, open the next turn after the prior result is readable. If a late join or controller swap is queued, apply it between rounds, then show the next active seat.

Opening cue **拉一格或两格 / Pull one or two notches**. After a turn, the handle first shows which seat acted and the catch that scored or slipped, then points to the next seat. At the end of the match, offer a fresh set with the same reel or a new seed.

## What the table can see

| Boundary | Shared screen and spectator replay | Seat policy and local input |
| --- | --- | --- |
| Lobby and handoff | Seat symbol, human/bot, ready status, quiet score display after a round, and whose confirmation is needed. | Control bindings and pending joins live in the local session. Headless active seats and legal actions come from rules. |
| Window opens | Current offer or reel, scores, active seat symbols, public countdown. The screen has one common view. | Policies receive only their own projected observation and legal mask. Inactive seats have an empty mask. Countdown controls when the local UI supplies `wait`. |
| Partial simultaneous lock | Show only which seats have committed. Keep the same neutral cue for every choice, including a manual `wait`. | Buffer choice IDs locally. A ready badge does not change rules state, runner activity or runner legal masks. The view may disable that seat's local controls. |
| Settled round or turn | Show the choices that have resolved, what happened to the objects, score deltas and the next actor or Continue. The final score and outcome remain visible through rematch confirmation. | Joint resolution applies all moves atomically. A turn exposes its applied action immediately. Emit a public event after the rule decision and render from it. |
| Future and recovery | Show the current situation until its window closes. Public replays contain only revealed events and public state. | Keep future offers, RNG, pending moves and raw host snapshots out of player and policy views. Raw snapshots support host restore and verification. A shared browser spec protects ordinary play, with hardware cues and runtime inspection outside that privacy model. |

The [Game API](../../../kits/schemas/game-api.md#browser-replay-and-environment-v2) owns the runtime interface. The [teardown](../teardowns/party-game.md) pins window and action semantics for the template and gives negative cases for projection, timing and handoff.
