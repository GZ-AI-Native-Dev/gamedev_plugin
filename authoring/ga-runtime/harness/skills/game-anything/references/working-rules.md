# How an agent works inside Game-Anything

These hold for any coding agent on any host, alone or as one of several agents on a shared project.
[Product rules](product-rules.md) say what the game must be; this page says how to work on it.

1. **Live state over documents.** Check numbers, file names and "done" claims against the code and
   by running the commands yourself. Open every external source you cite.
2. **Stop on a wrong premise.** If the task's premise is false, or the work would need files you were
   told not to touch, say so first and stop that part. Never work around it silently.
3. **Never fake.** No invented results, scores, screenshots, playtests or citations. Never loosen a
   gate, threshold, test or budget to make something pass. Never stop processes you did not start.
4. **Partial is fine, silent gaps are not.** Do what you can; for the rest, write the exact change
   still needed and why it is not done.
5. **Write from the game and track what ships.** Build rules, examples and checks around the
   player's decisions and the shared simulation. Record the provenance of shipped libraries,
   fonts and assets in the asset ledger. Read the [harness notices](../../../../THIRD_PARTY_NOTICES.md) for
   reusable components. Include applicable notices when a game is distributed independently.
   Record attribution required by a new asset in the workspace root `THIRD_PARTY_NOTICES.md`.
   Keep required upstream licence texts with the shipped files, including checksum-pinned
   font licences under `game/style-pack/`. Create original characters, levels and artwork.
6. **Look before you call it done.** Any change a player can see counts only after someone has
   looked at the screenshots: the first screen at desktop 1280×800 and phone 390×844 in each
   shipped locale, one mid-play frame and one result frame, next to the chosen reference.
7. **Keep evidence local, commit light media.** Keep briefs, milestone notes, review and QA
   records, screenshots, recordings and audio in the local workspace. Run verification with
   its required evidence available. A game's public media is one cover image and one short preview clip.
8. **Shared machines.** Run browser-heavy commands one at a time; treat a timeout under heavy load
   as "rerun once", not as a game bug. `ps`/`pgrep -f` also list your own process tree.
9. **Report what is true.** End each task with what changed (paths), the commands you ran with their
   real output, what passed or failed, what is unverified, and what needs the user's decision.
