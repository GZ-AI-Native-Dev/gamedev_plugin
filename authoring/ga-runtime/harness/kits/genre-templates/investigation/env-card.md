# Last Bell at Alder

An investigator uses partially revealed traces to solve six seeded incidents. The action mask exposes one idle action, available exhibits, log ties, accusation targets and advance through the hearing. Each wrong accusation spends scarce actions. The browser and the headless runner use the same shared deterministic kernel.

`observe` reports the current file with named integer slots, opened flags and disclosed timestamps. Log sources are 1 for field, 0 for derived and −1 when sealed. Unknown event time is −1, and unopened logs contain empty timestamp arrays. The clock offset is zero until disclosed and its visibility is represented separately. Unopened contents and all future files stay in private state. The supplied informed policy reads the public observation and mask.

The environment credits +1 for a solved file, −0.25 for an incorrect accusation and −1 when the shift ends in a loss. The terminal verifier returns the number of files proved and counts all completed, successful and unsuccessful files. Train and held-out splits use different deterministic seeds. Three tiers tighten both the action allowance and the total files required. Within a shift, files 3 and 5 cut the remaining capacity at the start of their respective pairs.

From the repository root, run `node harness/cli/ga.mjs env harness/kits/genre-templates/investigation` for a JSON Lines session. Use browser `?seed=1` as a deterministic opening and `ga arena <package> --split heldout --n 8` for matched informed and legal-random runs. Use the `train` split when fitting a new policy. The held-out split is reserved for evaluation.
