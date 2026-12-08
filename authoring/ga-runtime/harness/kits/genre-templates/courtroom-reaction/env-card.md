# Timely contradiction intervention

The browser and headless runners share the same kernel, authored operating rules and seeded packet state. Read the signed sheet, listen to the incoming call, and stop a contradiction once the decisive field is audible. Matching calls should move through the desk. A saved full record can add three points at the closing handoff.

| Contract | Value |
| --- | --- |
| Scenarios | Two authored shifts per theme, listed in `ga.json`. Each supplies the expected fields, numeric limits, available grounds and verdict thresholds. |
| Practice (0) | Four packets, two objection grounds, a five-second window and a lead above the clearance line. |
| Standard (1) | Full shift. While listening, `wait` picks up a clause and `pass` reveals the complete call. The decision window lasts 3.5 seconds. |
| Live wire (2) | Full shift. `wait` reveals one clause per step. A correct call while the statement is still on air gains one point. After the last reveal, another `wait` opens a two-second decision window. `arm` holds the current prefix or decision and gives a 1.5-second deadline for choosing a ground. |
| Seeds | Train 1000–1999, held out 400000–499999, showcase 700000–709999. Split changes which seeds are available. |
| Actions | `arm`, `wait`, `pass`, `leading`, `hearsay`, `relevance`, `speculation`, `character`, `expert`, `authentication`. Ground IDs are stable for tooling. Labels are supplied by the theme. `wait` advances two simulated seconds. |
| Observations | Shift, act, examination, phase, public signed sheet, heard claims and the English radio transcript. Includes decision time, trust, warnings, archive state and the legal mask in manifest action order. Signed numerical entries are strings with a comparison operator and tolerance. |
| Reward | +4 for a sustained call (+1 if on air), +1 for passing a proper call (+3 for a favorable record where applicable), −6 for releasing a contradiction, −4 for interrupting a proper call or calling early, −5 for choosing the wrong ground. Listening and waiting without a ruling give zero. |
| Verifier | At threshold with warning capacity remaining, the shift clears (`won`). Between the two lines it is held for review (`draw`). Below both thresholds or out of warnings it fails (`lost`). Final score is trust. Incorrect objections use a warning, with one warning protected during the opening act. |
| Policy | The informed baseline compares already-heard fields to the signed sheet. The arena supplies a seeded legal random baseline. Future packets, internal rulings and seed state are absent from policy inputs. |

Use `node harness/cli/ga.mjs env <package>` for the JSON Lines runner and `node harness/cli/ga.mjs arena <package> --n 8` for the held-out comparison. Add `--difficulty 2` for the interruptible tape. Browser `?fast=1` disables wall-clock inputs for exact scripted traces. In live mode, the first standard decision waits while the opening coach is active. The live-wire tape advances one clause at a time through the same Wait move.
