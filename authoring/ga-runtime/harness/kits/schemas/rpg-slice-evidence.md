# RPG vertical slice exit evidence

Run `ga build-id <package>` to get the current playable build digest. Save the following record
at `production/evidence/<milestone-id>/exit.json`, using the ID from `production/milestones.json`.

```json
{
  "buildDigest": "<digest from ga build-id>",
  "firstPlayer": {
    "seconds": 840,
    "uncoached": true,
    "route": "Harbour entrance to council vote",
    "start": "Fresh run at the harbour",
    "end": "The council vote resolves the charter dispute",
    "evidence": "production/evidence/slice/first-player.json"
  },
  "newContent": {
    "data": "game/data/encounters.json",
    "id": "charter-dispute",
    "outcome": "Council approved the revised charter",
    "evidence": "production/evidence/slice/new-encounter.json"
  },
  "regression": {
    "seed": 17,
    "priorOutcome": "Crew arrived with provisions",
    "outcome": "Crew arrived with provisions",
    "evidence": "production/evidence/slice/old-route.json"
  }
}
```

The quest ID is its `beat` field in `game/data/quests.json`. The encounter ID is its `id`
field in `game/data/encounters.json`. Keep all evidence files inside the package. The
first-player evidence records the build, route, start and end conditions and measured elapsed
time against the frozen brief. The replay files record the seed, action route and outcome.

Run `ga verify <package> --profile portfolio --only production --milestone <milestone-id>` to check the record.
