# Production chain

Operate one small line through three pickups. Connect the intake, the grade line and the first buyer. Each decision runs one tick. Reconnect the grade line and the dock separately once both buyers start ordering. Advance a stable route at the floor clock.

**Hook.** Paying to go faster can make the line stop sooner. Finished grades compete for the same stock rack. When a buyer fills, making more of their grade can take the last slot the other grade needs. Keep the first dispatch simple, then let the two trucks compete for stock on the second pickup.

## Line model

Dispatch existing finished stock, then process existing feed, then add new feed. A lot moves across one stage per tick. The two grade outputs share an integer stock limit. Grade A can never settle a grade B order. Each shift has an independent rate per processor and dock. Press overtime and dock overtime affect one tick at known costs. A route switch also uses the step and incurs a changeover cost. Material and processing costs are booked when incurred. The buyer pays only for lots accepted up to their outstanding order, and pickup charges a fee for each lot still due. Stock survives a pickup and keeps its grade.

The source literature supports the sequence of operations, rate constraints, starvation and downstream blocking. Buyer demand, prices, abstract lot sizes, fees and timings are fictional and specified in the authored rules tables. The grade name identifies a dedicated route. This template does not simulate continuous flow, material grades produced simultaneously by the same machine, commercial safety procedures or market pricing.

## Opening and shift

- Start the feeder. Raw lots appear on the nearest belt.
- Link the first grade line. Stock appears on the shared deck.
- Open the first dock. Follow the first shipped lot from the rack to the truck.
- Read the numbers beside each machine and order. A hollow circle marks starvation and a striped plug marks blockage. Try overtime at the stage that lacks capacity.
- On pickup, check both fresh orders. Finish the final dispatch, inspect the profit breakdown and retry the same seed.

The normal run takes 25–26 inputs. Pacing is player-controlled. Advance with the floor clock at any time.

## Art and sound

The default uses flat-vector sign silhouettes, quiet terraced ground, and rounded cream controls. Alder Press uses a low-resolution scene with a berry dusk sky, apple rows and warm timber machinery. Night Edition uses bold ink lines, yellow/pink color blocks and coarse halftone in an urban pressroom. All machine silhouettes, scenery, vehicles, workers and moving stock are drawn in code. Distinct material shapes distinguish the grades independently of color.

Wave flags and the floor signal move at rest. Flow, gate changes, blockage and dispatch animate after inputs. First shipping and the final receipt have a separate visual accent. Reduced motion preserves static queue and status marks. Shared synthesized cues acknowledge productive and stalled ticks when sound is enabled.
