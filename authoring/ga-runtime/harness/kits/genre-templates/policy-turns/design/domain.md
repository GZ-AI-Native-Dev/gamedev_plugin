# Policy-turn world rules v1

The selected domain and its constants are in `game/data/rules.json`. This is an authored
fictional operator's model in site units. It makes no claim about operating real equipment.

## K1. Wait for queued changes

One shift has two actions. An order changes the instrument now and the crew signal settles
the shift. At settlement the current setting, minus nominal setting and the authored
expectation offset, is recorded as a signed command. A weighted piece of that command
acts exactly `turns` completed shifts later. Earlier queued settings still act while newer
settings wait. They reduce activity by the weighted pull times instrument sensitivity.
Activity persists and contributes to the next core reading. The core reading blends
previous core, expectations and previous activity. Strain is the target strain minus
activity times strain slope.

A neutral-weather outlook advances the current queue for `reviewTurns`, holding today's
setting and trust, with zero new incident or guidance. Closing requires both the current
and forecast readings inside the displayed band, both strain readings at or below their
limit, and today's trust at or above its floor. The emergency reading ceiling, strain
ceiling and zero trust are immediate losses.

## K2. Commit the crew signal

A stronger signal immediately lowers expectations in proportion to current trust. A weaker
signal raises them. A steady signal pulls expectations toward target in proportion to
trust. A directed signal also changes this shift's activity based on trust. On the next
order a matching sign earns the kept adjustment, the opposite sign incurs the broken
adjustment, and a half-step after a steady signal incurs the surprise adjustment. Holding
after a directional signal earns neither. The reading, expectation and instrument-alignment
thresholds also change trust at settlement. Trust stays in [0,100].

## K3. Read the pulse

A pulse incident adds to a transient reading component, separate from the core reading.
Between pulses that component decays by the authored persistence factor. A pulse can also
disrupt activity in the same shift. A load incident instead changes the persistent activity
directly. An incident can be restricted to authored difficulties. The crew bulletin announces the current event category. Future events and their
strengths remain private.

## Scoring

Settlement reward is the previous loss minus the new loss divided by 10, rounded to two
decimal places. Loss is squared reading error plus squared strain error against the site
targets. A terminal win adds 1 and a loss subtracts 1. An order returns zero reward.
The terminal score is 100 minus the accumulated settlement loss. Compare the same seed
and order sequence with a single changed lag stage to isolate timing effects.
