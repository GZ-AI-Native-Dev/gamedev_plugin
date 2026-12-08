# Branching story

Three original release desks share the same 21-turn story engine. An early
promise can bring the creator back with a signature or leave the player at
the dispatch desk. A release can feature the original contribution, switch
to an alternate or house work, or fall through for a stated cause.

| Theme | Setting | Binding public licence | Style |
| --- | --- | --- | --- |
| `default` · The Lantern Edition | Community print shop | CC BY-ND 4.0 | Ink & Paper |
| `radio` · Six on Air | Railway-neighbourhood radio booth | CC BY-SA 4.0 | Bold Comic |
| `cinema` · Courtyard Reel | Outdoor film programme | CC BY-NC 4.0 | Cozy Pixel |

The recommended opening action is on the docket itself. After the opening,
choose a proposal at one of the two clips or let the opportunity pass.
Each wait advances the story. Pause and retry are available in the top bar
and on the result. Language switching preserves the episode.

From the Game-Anything checkout:

```sh
node harness/cli/ga.mjs serve harness/kits/genre-templates/branching-story
node harness/kits/genre-templates/build.mjs branching-story radio .ga-tmp/my-radio
node harness/kits/genre-templates/build.mjs branching-story cinema .ga-tmp/my-cinema
node --test harness/kits/genre-templates/branching-story/template.test.mjs
node harness/kits/genre-templates/branching-story/materialize.mjs default --check-default
```

Copy one authored `themes/<name>/theme.json` and its matching `rules/<name>.json`
to add a theme. The four local art slots are the workroom, its device,
the two docket positions and painted copies. The three existing rooms are
`press`, `radio` and `cinema`. To author a new domain rule, edit the scenario
table and rule implementation first, then update the cited authority,
localised text, route cases and observation contract if needed.

Use the family materializer with `default --sync-default` to write a fresh default package under workspace scratch after editing the authored inputs. It can also materialize
an individual theme directly. Each materialized package can check its own
rules with `node build-rules.mjs --check`. Run `ga verify` against a disposable
copy and keep review media in local QA evidence.
