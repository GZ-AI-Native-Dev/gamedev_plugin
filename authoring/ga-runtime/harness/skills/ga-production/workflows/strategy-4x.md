# Civilization-scale 4X

Choose a whole historical or cultural field and define playable countries, overlapping eras and
region packs in the PRD. A slice should let the player discover, settle, contend, reform and win
through a complete small campaign. Pick one frontier where geography, supply and institutions
produce different viable openings. Use factions and region asymmetry supported by the subject.

Write `design/strategy-4x.md` using these headings. An era list and attack buttons are a thin draft.

- **Era and victory model** explains entry, thresholds, competing victories and counterplay before
  each victory locks in.
- **Civilizations and asymmetry** identifies each slice faction's originating country, geography,
  distinctive decision, opposing response and local character or unit silhouette.
- **Turn order and diplomacy** gives tie order, visibility, information leakage, resource cost and
  a worked pact with consequences if broken.
- **AI and counterplay** names goals, available information, threat priorities and a reproducible
  replay for each opposition policy.
- **Campaign scale** gives the one-playable-civilization-per-country inventory for the scoped
  subject, maps eras to region packs, and reconciles every intended addition with a milestone.

Author `game/data/factions.json`, `techs.json`, `regions.json`, `units.json` and `scenarios.json`
under the same directory. IDs link starting regions and units, tech prerequisites, movement,
counters and beat scenarios. Test a full scenario from each distinct slice faction's opening,
verify tech unlock order, and check one treaty or territorial swing with two different policies.
Show the change on the map with faction motion and an in-world HUD or landmark cue. Land each
later country and region as a data pack, and replay an old region to catch changes in defaults.

## Content increments

Use the content pack for country rosters, region links, research and civic prerequisites, units,
districts, era unlocks and victory thresholds. Apply the [JSON Schema](../content/strategy-4x.schema.json)
and reference checks with the [Node authoring command](../content/README.md) before replaying the milestone.
