# Carrier field rules, version 1

## 1. Motion

A fictional source holds a carrier and several receiving platforms in one plane. The source stays still. Each platform travels counterclockwise at angular rate √(μ/r³). The carrier coasts on a Kepler ellipse. Its specific energy is v²/2 − μ/r and its period is 2π√(a³/μ). Each rules table supplies the field strength μ and permitted radial envelope. Positions are in chart kilometres, velocity in kilometres per second and time in seconds. Nothing in the model represents local atmospheric flight.

A burn instantly adds or removes 200, 50 or 10 m/s along the direction of motion. Guidance permits a burn on a nearly circular path or within half a tick of an apsis. Consecutive burns at the same stop must face the same way. Coast advances one tick and Skip advances the authored number of ticks. The first campaign leg locks retro and Skip while the player learns how to stretch the ellipse.

## 2. Timing

A transfer between differently sized rings runs half the period of an ellipse whose semimajor axis is the mean of their radii. The departure lead is π minus the receiver's motion over that time. The view marks a window within 0.9 capture radii of the ideal lead. For a receiver ahead on the same ring, dropping briefly to a shorter path lets the carrier gain phase. A receiver behind calls for a longer path.

The chart draws the current path and predicts closest approach from finite samples. Dock availability uses the exact current position and fuel. A long coast can pass between two docking opportunities.

## 3. Fuel, capture and failure

The burn cost is current wet mass multiplied by 1 − exp(−|Δv|/vₑ). The wet mass sums dry mass, cargo and fuel. A leg starts with fuel computed using the reference manoeuvre, cargo and the authored margin, capped by tank capacity. A close-pass task specifies a fixed reference budget instead.

Dock is legal within the capture radius if the tank can pay for matching the receiver's velocity, with the receiver's velocity brought to the carrier's bearing, plus a distance surcharge. Docking advances the delivery count, loads the next manifest and credits remaining fuel. The final dock ends the run.

A burn that would produce an unbound path or an apoapsis beyond the chart limit is illegal. A bound path can cross the hazard radius. The crossing ends play during time advancement. An earlier deadline takes precedence over a later crossing. Reaching the move cap before delivering every load ends the run. Train and held-out episodes use the same operations with generated contracts.

The signed rules and per-theme data are the specification for the fictional field. The thresholds and units describe gameplay, with no claim of equivalence to any real vehicle.
