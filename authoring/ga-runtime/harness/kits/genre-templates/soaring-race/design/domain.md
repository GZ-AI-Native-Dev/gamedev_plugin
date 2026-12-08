# Soaring Cup rulebook v1

This is the family specification for three fictional race circuits. The
numbered entries in `game/data/rules.json` are the steward's published
equipment and course table. Units are metres, seconds and km/h for airspeed.
Runs integrate four half-second updates per crew command.

1. **Bank and stall.** Load factor is `1/cos(bank)`. Stall speed is wings-level
   stall speed × square root of load factor. A stall deducts the tabulated
   height, levels the wing and disables commands during a two-tick recovery.
2. **Straight glide.** Sink follows the published quadratic polar. Acceleration
   exchanges height for airspeed. The speed-to-fly comparison minimizes
   (sink − vertical air + climb credit) / ground speed. Headwind reduces
   ground speed for the same airspeed.
3. **Lift.** The seeded vents emit columns with a timed ramp, plateau and fade.
   Column strength falls with squared radius inside the core. The outer
   annulus adds sink, some sources are unmarked, and all columns drift with
   the wind. While banked, the circle centre moves toward nearby active
   columns at the published maximum centring rate.
4. **Arrival.** The direct-glide margin samples the finish and intervening
   terrain using the conservative glide ratio and the course reserve. Race
   success means passing the finish above the ground within the tick limit.
   The margin is a forecast. The verifier uses measured crossing or ground
   contact. Beating the rival gives 20 more points.
5. **Visibility.** Young, far and cloudless columns can be missed by sight.
   The instrument reports vertical air at the wing. No private vent schedule,
   exact lift strength, generator state or seed enters the policy observation.

The course is reduced to one track axis and the cross-track component of an
orbit. There is no free lateral steering, crosswind, control-surface model,
aerodrome procedure or flight training claim. Route choices are decisions to
leave the direct glide for specific columns and when to return to it.
