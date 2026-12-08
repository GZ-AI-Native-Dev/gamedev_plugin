# Survey Rules v0.1.0

## Site turn and settlement

A shift has eight sites. Rover A moves first, then rover B. Each can stay or step one square north, east, south, or west. Rovers cannot occupy the same square, the target, the screen's current or next tile, or a wall. B may enter the square that A just vacated. A raised stand is traversable.

Select the marker to commit both readings. The screen advances exactly one square before the exposure, as shown by its dashed destination. Surveying a valid pair records one fix. A blocked or narrow pair loses the site, as does skipping it. The next site deploys both rovers in its own starting locations. Two misses fit inside the standard shift's quota of six fixes. The result appears after all eight sites.

## Terrain and geometry

The board is seven columns by six rows. Each wall occupies the full square footprint with a flat top. A rover on the floor looks from height 1. A rover on a raised stand looks from height 4. A marker is at height 1. Low walls are height 2 in the quarry and archive, and height 3 in the nursery. Tall walls and screens are height 5. A straight ray touching a closed wall footprint at or below its height is blocked, including exact edge and corner contacts.

Two unblocked rays must form the minimum acute separation given in the site configuration. Using the acute angle discounts both near-parallel and near-antiparallel observations. An angle equal to the configured minimum is accepted. This requirement approximates the need for a usable survey triangle. Coordinates, uncertainty packets and survey adjustment are outside this game.

## Layout notation

Use one glyph per cell. The rows run from top to bottom, and columns from left to right. The materializer checks dimensions, required markers, the screen's one-tile move and a fair solution at the hardest tier.

| Glyph | Object |
| --- | --- |
| `.` | Floor |
| `^` | Elevated stand |
| `:` | Low wall |
| `#` | Tall wall |
| `A` and `B` | Initial rover stands at floor height |
| `*` | Survey marker |
| `?` and `!` | Moving screen's starting cell and next cell |

The fixed first board teaches the two moves and a fix. Later sites draw from three authored pools in order. A seeded reflection changes the compass directions without changing physical solvability.
