# Game feel and juice

Game feel is the player's sense that their input does something, now, with weight. "Juice"
is the extra feedback that makes an action satisfying. In Jonasson & Purho's *Juice It or Lose
It* (the developer conference 2012) a plain game is made satisfying live on stage with small tricks (particles,
reactions). In the *Art of Screenshake* talk (Nijman, Control Conference, Amsterdam, 2013)
a deliberately dull side-scrolling shooter gets 30 small tweaks, e.g. kicking the screen
opposite to the gunfire. The counterweight is
The game-feel talk author's *Don't the live game-feel demonstration* (the developer conference 2014): polish that does not fit the world
(off-palette effects, needless bounce) reduces immersion. Juice must serve readability of
consequences, not decorate.

Feedback makes the consequences of the game's rules unmistakable. Reserve the strongest
effects for events that change play, such as a bank run, a default, or the vault crossing the
reserve line.

## 1. Latency budget

| Limit | Meaning | Source |
|-------|---------|--------|
| **0.1 s** | feels instantaneous; the result itself is enough feedback | Nielsen 1993, after Miller 1968 and Card et al. 1991 |
| **1 s** | flow of thought stays uninterrupted | same |
| **10 s** | attention stays on the task | same |

Targets for Game-Anything (house rules derived from the above):
- **Input acknowledgement ≤ 100 ms** from the click/key to a visible change on the thing
  clicked (pressed state, flash, sound). Aim for the next frame (≤ 16.7 ms at 60 Hz) for
  direct manipulation.
- **World answer starts ≤ 100 ms**; its animation may run longer but **never blocks input**:
  the state is already final (rules are instant, the view animates toward state), so a new
  click fast-forwards the old animation.
- **Turn resolution ≤ 1 s** of mandatory watching; longer sequences (night summary) are
  skippable by the next action.
- Precision and deadline decide how sensitive an action is to delay (Claypool & Claypool 2006:
  a sniper shot vs moving troops). Turn-based choices tolerate a slower world answer, but the
  acknowledgement still has to be instant.
- Show pressed state on pointer down; commit on pointer up (web accessibility criterion 2.5.2).

## 2. Anticipation → impact → settle

Animation principles (anticipation, follow-through, slow in/slow out: Thomas & Johnston,
*the animation handbook*, 1981, ch. 3 "The Principles of Animation"). Each meaningful event has
three phases:

| Phase | Purpose | Duration (house defaults, 60 fps) |
|-------|---------|-----------------------------------|
| **Anticipation** | tells the player something is coming; for world events (a crowd gathering, a loan card trembling before default), not for the player's own input | 100–300 ms, or a whole turn as a telegraph |
| **Impact** | the moment of change: peak scale/flash/shake/sound, the number delta appears | 1–3 frames to peak; delta chip appears at once |
| **Settle** | returns to rest so the new state is readable: ease-out, small overshoot (5–10 %), particles fade | 150–400 ms |

Never put anticipation between the player's click and the acknowledgement: that is latency.
The acknowledgement is immediate; anticipation belongs to consequences the world produces.

Numbers: tween a counter over 300–600 ms, but show the signed delta chip (`−15`) at once so the
result is readable instantly, and in `?fast=1` jump straight to the value.

## 3. Screenshake

- **Scale with importance**: none on routine actions; small (2–4 px at 1080p) on notable
  events; ≤ 12 px for the biggest (house rule). Duration 100–300 ms with decay.
- **Smooth, not white noise**: drive offsets from smooth noise or damped sine, translation plus
  ≤ 1° rotation; random per-frame jitter reads as a glitch.
- **Shake the world, not the text.** HUD, buttons and numbers stay still so they remain
  readable and clickable.
- **Directional**: kick away from the impact source when there is one.
- **Off under reduced motion** and behind an in-game setting (game guidance intermediate: "Provide an
  option to turn off / hide background movement"; web accessibility criterion 2.3.3 Animation from Interactions).
- Camera-juice math for shake and smoothing is covered by Eiserloh's *Juicing Your Cameras
  With Math* (GDC 2016); the talk's internal details were not verified here.

## 4. Hit-stop (freeze frames)

A brief freeze at impact that sells weight. Sakurai describes it as the pause that emphasises a
hit's power ("both parties momentarily freeze"), with a cap so it never grows without limit
(Famitsu column vol. 490, 2015, English translation by Source Gaming). Reference values from Smash Bros. (SSBWiki): Smash 4 hitlag
`⌊(d·0.3846 + 5)⌋` frames → ~8 frames (133 ms) for a 10 % hit; Ultimate `⌊(d·0.65 + 6)⌋` → ~12
frames (200 ms); cap 30 frames.

For browser learning games, reserve 50–120 ms for the 1–3 most consequential event types.
Freeze the world view only. Input stays live, a click can end the freeze, and `step` never waits.
Use a single presentation-clock deadline for the active stop. When impacts overlap, extend it
to the later deadline so an earlier expiry cannot release the newer stop. Drive shake decay and
HUD tweens with elapsed time so they can complete while the scene holds.

## 5. Flashing and photosensitivity

- **≤ 3 flashes in any 1-second period** (web accessibility criterion 2.3.1, Level A), unless the flash is below the
  general and red flash thresholds.
- A *general flash* is a pair of opposing changes in relative luminance of ≥ 10 % of the
  maximum where the darker image is below 0.80; a *red flash* involves a saturated red.
- Area threshold: concurrent flashing area under 0.006 sr (≈ 25 % of a 10° visual field); the web accessibility standard
  approximates it as a 341×256 px rectangle on a 1024×768 screen, i.e. ~11 % of screen area.
- Practice: damage or alarm signals are vignettes or edge glows with ≥ 100 ms ramps, not full
  screen on/off; avoid saturated red full-screen pulses; avoid high-contrast stripes and
  repetitive patterns (game guidance basic: "Avoid flickering images and repetitive patterns").

## 6. Sound

- Every player action has a short acknowledgement sound; success and failure sound different;
  each key event has a distinct sound (game guidance intermediate).
- No information by sound alone (game guidance basic); every sound cue has a visual twin.
- Separate volume for effects and music, plus mute (game guidance basic); remember the settings (game guidance
  basic: "Ensure that all settings are saved/remembered").
- Start or resume the `AudioContext` on the first gesture (ga-build trap).
- Repeated sounds: vary pitch/sample slightly to avoid fatigue (house practice); cap
  simultaneous voices; duck music under important cues.

## 7. Easing and timing

Use the standard easing equations to shape acceleration and deceleration. The cited 2002 motion and tweening chapter (ch. 7) derives the curves.

| Motion | Curve | Duration (house defaults) |
|--------|-------|---------------------------|
| Response to input (press, pop-in) | ease-out (fast start reads as responsive) | 80–150 ms |
| Element entering | ease-out, optional small overshoot / spring | 150–250 ms |
| Element leaving | ease-in | 100–200 ms |
| Moving between two places (coin to vault) | ease-in-out, arc path | 250–600 ms, scaled by distance |
| Panel / sheet | ease-out | 200–300 ms |
| Scene change | crossfade | 300–500 ms |

Linear only for things that represent time (progress bars, timers). Use elapsed time, not frame
counts, so background tabs and slow machines stay correct (ga-build).

## 8. Juice budget and the reduced-motion map

In `flow.md` §8, assign each game event a tier and identify the spot in the scene where its
consequence should read. Start with two or three feedback channels and tune by watching actual
play. These browser-game starting values combine the existing harness budgets with the peer
feedback tiers. Effect duration runs from the first visible answer through settling. Shake
amplitudes are measured at 1080p.

| Tier | Example | Duration | Hit-stop | World shake | Particles | Sound | Number pop |
|------|---------|----------|----------|-------------|-----------|-------|------------|
| Small | A customer hands over a deposit | 80–150 ms | 0 ms | 0 px | 0–4 at the contact point | One soft clink | Show the signed change immediately when useful |
| Medium | The vault drops below reserve | 150–300 ms | 0 ms by default, 50–60 ms for a major impact | 0–4 px for 100–180 ms | 6–12 local sparks or dust motes | A distinct cue for the resulting state | Show the signed change immediately and ease the counter toward its new value over 300–600 ms |
| Large | The run peaks and the bank shutters | 250–600 ms for the impact and settle | 100–120 ms | 6–12 px for 150–300 ms | 20–40 in a short, scene-local burst | A signature cue with room in the mix | Show the signed change immediately when it matters and leave the final value readable |

Place the primary cue on the affected object. For example, let the reserve bar physically
unlatch before the crowd reacts, then use the HUD to show the amount. Give failure a silhouette
or composition of its own. Pair alarm colour with shape, pose or movement. Pool particles and
cap simultaneous bursts so a busy scene stays readable.

Reduced motion (`prefers-reduced-motion: reduce` or the in-game toggle, browser API documentation):

| Effect | Reduced variant |
|--------|-----------------|
| shake, parallax, zoom punches | off |
| moving tweens (coin arcs, sliding panels) | crossfade or instant |
| pulsing highlights | static outline + icon |
| hit-stop | keep (no motion) or off |
| flashes | slow fade |

Scaling and panning large objects are typical vestibular triggers (browser API documentation); opacity changes are
not motion animation under web accessibility criterion 2.3.3.

## 9. Check the graybox with the text hidden

Build the true core loop with placeholder art and reach both endings before producing final
assets. Turn off DOM and SVG lettering while you play. Use value and distinct silhouettes to
identify the actor, target, interactable objects and hazards at play size. Record the nearest
reference game and the difference in your core interaction. Use the reference to check clarity
and pacing, and draw your own objects and layout.

- Capture the target with and without its control mark. For a transparent hotspot on a DOM or
  SVG prop, `data-ga-world-object` on the prop lets the verifier isolate its pixels. For a
  canvas sprite, mark the sprite-aligned hotspot with `data-ga-world-object` so the verifier
  can check for local contrast through the hotspot. Put both inside `data-ga-world`.
- Capture the same starting scene with an action and without input. Look for an action-dependent
  change in the world. Use `data-ga-hud` on the HUD bands so the comparison can exclude them.
  The automated no-text check allows up to 300 ms for that evidence. Keep the 100 ms design
  target in §1.
- Compare settled win and loss frames from the same seed. Check both can also be told apart
  by silhouette or composition by someone who has never seen the rules.
- Fire two impacts 30 ms apart. Verify that motion settles, the second stop completes, and
  another purposeful input works during the freeze. Check a paused or stuck screen by
  comparing it against equivalent play without input.
