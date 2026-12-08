# {title}

{capability}

The local browser is authoritative for the cues visible to a human. The same compiled rule file runs
headlessly. The session has 20 invitations, including two that wait at the marked position so a new
player can try the contact. The three difficulty quotas are {targets}. Later windows narrow and the
oscillator speeds up. Headless difficulty also changes the lead-in gaps.

## Interface

- `act` (and `act-return` on the second invitation) commits one contact at the current phase. It resolves the invitation immediately.
- `wait` advances one {tickMs} ms tick. It is the single idle action and can move the next invitation
  into view once this one times out. The browser also sends waits from its live clock after the opening.
- The observation contains counts, streaks and the current instrument readout: integer cycle length,
  current phase, target marker and tolerance in ticks. A phase marker at tick zero wraps across the
  cycle boundary. A signed error remains in the completed run history for review. The policy sees
  the current gauge only. The future cue queue and generator are outside the observation.
- A successful contact rewards `1 / quota`. Other transitions give zero, with an additional +1
  for a terminal win or −1 for a terminal loss. In-game points and perfect hits are a separate
  replay score. The terminal verifier reports a win after the final cue if the player meets the
  quota. Its score counts successful contacts.

## Reproduce

- Train seeds 100000–199999. Held-out seeds 400000–499999. Showcase seeds 700000–709999.
- `node harness/cli/ga.mjs env <package>` runs the same rules with JSONL.
- `node harness/cli/ga.mjs arena <package> --split heldout --n 8` compares legal random and the informed
  policy. Its policy reads distance to the marker from the instrument, waits outside the band and
  acts inside it. Browser test input is deterministic with `?fast=1`.
- `node <package>/build-rules.mjs --check` checks compiled inputs. A single replay can be recreated
  using the seed and ordered contact and wait actions. There is no wall-clock input to the kernel.
