# Production templates

Copy the relevant headings into the target file and replace every drafting prompt with a game
decision and its observable consequence. Use ATX Markdown headings and keep the required titles.
The JSON rules in [workflows](../workflows/) give the exact per-section minimums. Keep headings
in English for the artifact contract. Write the content in the project's language.

| Template | Package artifact |
| --- | --- |
| [Concept](concept.md) | `design/concept.md` |
| [PRD](prd.md) and [GDD](gdd.md) | `design/prd.md`, `design/design.md` |
| [World and character bible](world.md) | `design/narrative.md` |
| [Systems and balance](systems.md) | `design/systems.md`, `design/balance.json` |
| [Level](level.md) | `design/levels/<beat>.md`, one per beat |
| [Art and assets](art.md) | `design/art.md`, `design/style-frames.json`, `design/assets.json` |
| [Audio](audio.md) | `design/audio.md`, `design/audio-events.json` |
| [UX](ux.md) | `design/flow.md` |
| [Production plan](production.md) | `design/production.md`, `production/milestones.json` |
| [Milestone](milestone.md) and [State](state.md) | `production/<milestone>.md`, `production/STATE.md` |
| [Playtest plan](playtest.md) | `design/playtest.md` |

Open the selected workflow Markdown for its additional document prompts and testing procedure.
Use the [data contract](../DATA.md) and the selected workflow JSON to author data and results.
