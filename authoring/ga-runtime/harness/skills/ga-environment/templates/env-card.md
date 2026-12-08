# Environment card · [game and release]

Fill this card for every published release and keep it with the game's evaluation evidence.

- **Rules and build** · [Game ID, version, rules digest, headless and browser entry points.]
- **Capability** · [One primary capability, practitioner, repeatable action and typical decision horizon. Where does the player see the consequence?]
- **Tasks and difficulty** · [Generator entry point, scenario families, difficulty axes, step budget and measured success at each served band. Record the policy and sample used to select the 20–80% window.]
- **Splits** · [Training, held-out selection, untouched final evaluation and public showcase. Record generator versions, seed ranges, group holdouts and selection history. Keep sealed seeds and task specs with the evaluator.]
- **Observation and actions** · [Seat mode, public signals, legal moves and parameter spaces, private information and counterfactual leak checks. Attach evidence from a positive leak-detection test.]
- **Verifier** · [Rules hook, terminal outcomes, success threshold and metrics. Explain reward timing and reconciliation against verified score; record how timeouts and invalid moves are counted.]
- **Known exploits and limits** · [Verified shortcuts, scope and impact, mitigations and open issues. Record simulator assumptions and claims outside the measured capability.]

| Frozen policy and version | Evaluation family and difficulty | Outcome or score | 95% interval and method | Independent seeds | Action/model budget |
| --- | --- | --- | --- | --- | --- |
| Legal random | […] | […] | […] | […] | […] |
| Greedy immediate reward | […] | […] | […] | […] | […] |
| Tabular or linear learner | […] | […] | […] | […] | […] |
| Informed reference / checkpoint | […] | […] | […] | […] | […] |
| LLM adapter if evaluated | […] | […] | […] | […] | […] |

[Record commands, fixed policy checkpoints, process and model budgets, reward and verifier evidence,
failure counts and trace locations. Publish a public replay projection and reserve raw traces for
the evaluator. For multiplayer, record the matchup, seat rotations and frozen opponent versions.]
