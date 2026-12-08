# Auto-battler

**Last Dispatch** races two crews through a parcel depot. Hire three workers, place them on the line and ring the bell. Each heat ships a new batch. A full handoff bay stops the post behind it, so staff the busiest part of the line before looking for speed elsewhere.

| Theme | Art pack | Rule changes |
| --- | --- | --- |
| Last Dispatch (`default`) | Ink & Paper | Postal shifts, even hire prices, tight closing bays |
| Mill Run (`mill`) | Flat Vector | Grain batches, expensive front specialist, tight second bay |
| After Hours Press (`press`) | Bold Comic | Poster runs, costly press hire, tight first bay |

Play from the repository with `node harness/cli/ga.mjs serve harness/kits/genre-templates/auto-battler`. Use `?lang=en` or `?lang=zh-CN`, and `?seed=17` to replay a schedule. The language switch preserves the seed and crew. `?fast=1` is for scripted replays.

Until the parent builder registers the family, materialize with
`node harness/kits/genre-templates/auto-battler/materialize.mjs mill .ga-tmp/my-mill`.
Each theme needs a matching `themes/<name>/theme.json` and `rules/<name>.json`.
Use `node harness/kits/genre-templates/auto-battler/materialize.mjs --sync-default` after editing authoring inputs. In a standalone materialized game run `node build-rules.mjs --check` to compare the embedded rules with the local data and sources. Run `node --test harness/kits/genre-templates/auto-battler/test/*.test.mjs` from the repository.
