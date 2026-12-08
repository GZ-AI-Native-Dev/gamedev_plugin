# Animation planning

Freeze the interaction and the camera before polishing the clip. A scene can have music, weather
and several actors, but reserve the strongest silhouette change for the person or thing that
made the result happen. Name the relevant visual constraint from `design/art.md` for each
game event. Specify the event, the actor, the prop, the visual/material treatment and the
contact sound in one row.

## State and transition chart

This lockkeeper example uses the H2 state names. Elsewhere, name states for the local craft.

| From | Trigger | To | Blend or cut | Interrupt and resume |
| --- | --- | --- | --- | --- |
| Idle | Route to sluice accepted | Walk | 80 ms, foot phase preserved on retarget | New destination retargets from rendered position. |
| Walk | Foot plants at crank | Work | Blend for 60 ms after the foot plants and anchor the hand to the crank. | A newer input may settle the old pose immediately. |
| Work | Mechanics commit jam | Reaction | Cut to braced pose on the first frame | Jam pose and latch marker persist until cleared. |
| Work | Mechanics commit clear passage | Celebrate | Work contact hands off to cheer | Next input settles the sequence and uses the new legal actions. |
| Any affected state | Rules commit loss | Fail | Cut on impact and hold a distinct final silhouette. | Reset clears effects, pending sound and camera before placing cast. |
| Reaction or celebration | Presentation recovery ends | Idle, walk or work | 80–120 ms matching the supported weight | Select next pose from current cast goal. |

Track looping idle and walk separately from one-shots. Give an action or result priority over
ambient gestures. For repeated strikes, reuse the outgoing displayed pose as the start of the
new blend, or cut on contact. For directional cues, keep the gameplay heading stable through
the impact. Use the same contact time to align prop, character and sound.

## Timing chart for a player-operated lock

| ms from input | Pose and props | Camera and effects |
| ---: | --- | --- |
| 0–32 | Hand braces, handle depresses, latch index updates | Frame stays on the handle, soft click. |
| 32–96 | Weight shifts as the wheel pushes back from torque. | Small handle accent at the contact point. |
| 112 | Latch seats and water starts answering | One spray, projected ripple and metal contact cue. |
| 160–320 | Character follows through as the mechanism settles. | Ring widens and fades around the persistent outcome shape. |
| 520 | Recovery complete | Restore gameplay framing. |

For a world-originated warning, add a 100–300 ms anticipation or a full turn of telegraph.
Reserve 50–120 ms hit-stop for large impacts and cap ordinary mandatory resolution at 1 s.
Record key times in milliseconds. At 60 Hz, 1 frame is about 16.7 ms, but a sprite exposure
can last several frames. Time action and hold by elapsed time so it reads on a slow phone.

## Twelve principles at play size

The numbers below are starting points for browser games. Material, spacing, and legibility at
the actual camera scale decide the final values. For terminology and examples of how keyframes
carry traditional animation principles, see [Animation principles for computer graphics, 1987](https://www.cs.utexas.edu/~fussell/courses/cs384g-fall2011/projects/animator/lasseter.pdf).

| Principle | Starting measurement in engine |
| --- | --- |
| Squash and stretch | Land a soft body on a 0.88× vertical key for 50–80 ms and expand width to roughly 1.14×. Keep a rigid tool's geometry fixed and flex the hand or mount. |
| Anticipation | Give a 100–300 ms world telegraph and answer the player's own input within 100 ms. |
| Staging | Hold the contact silhouette open for 2–4 displayed frames. Check silhouette and prop overlap at the smallest supported viewport. |
| Straight ahead and pose-to-pose | Key 3–5 poses for an interaction (ready, brace, contact, follow, settle). Simulate loose sparks between poses at the view's elapsed step. |
| Follow through and overlapping action | Delay coat, line or hanging tool by 30–80 ms and settle it 100–250 ms after the primary mass. |
| Slow in and slow out | Give a 240 ms transfer about 40–60 ms at each eased end. Use a hard arrival on intentional collisions. |
| Arcs | Start with a 10–20% rise relative to throw distance. Constrain a grabbed handle to its actual pivot. |
| Secondary action | Delay the glance or free hand by 50–120 ms and start with 3–6° of rotation. Check that the reaction reads behind the main verb. |
| Timing | Compare a 100–160 ms light press with a 230–360 ms heavy pull while keeping initial acknowledgement on the first available frame. |
| Exaggeration | Amplify the key pose by 10–20%, then inspect silhouette, hand contact, and neighboring hit targets. |
| Solid drawing | Overlay 4–8 landmark poses. Hold a planted foot or tool contact to within 1–2 CSS px at final play scale and check volume through the turn. |
| Appeal | Compare 3 distinct silhouettes and two pose rhythms at the intended camera. Give the role one identifiable pose and one characteristic recovery. |

Reuse clip data and contact marks across levels. Expand the cast only after the slice's hero
verb still reads with the camera moving, with effects stacked and with text hidden.
