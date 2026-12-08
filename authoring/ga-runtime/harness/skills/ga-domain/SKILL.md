---
name: ga-domain
description: Source the real rules that drive a Game-Anything game, map them to player decisions and consequences, and test the shared simulation against them. Use when re-theming a template or adding a domain rule to a playable slice. Not for choosing the genre or grading a finished build.
---

# Domain ground truth

Start from the practitioner, verb and stakes chosen in [activity first](../ga-game-design/references/activity-first.md). Source the decisions that the current slice actually needs. A bakery shift starts with weighing, mixing and baking under time pressure. It gives the player a counter, tools and orders to work with.

## 1. Open the sources

- Start with the source that governs the decision in this setting. Use the applicable regulation or standard for an obligation, the maker's manual for a tool, a reference text or dataset with documented methods for a physical or empirical rule, and a practitioner guide or observation for a workflow.
- Read the relevant passage and its exceptions. Record author or issuing body, title, edition or effective date when available, section or page, and URL or a retrievable local reference. For datasets, include release, variable, units and population. For observation, record the role, setting, date and observed decision without private details.
- Check which version, location and operating conditions apply. When sources disagree, resolve the difference by scope or ask the domain expert to review the competing evidence. An unresolved rule that changes an outcome stays open. Narrow the scenario to cases the available evidence supports.
- For regulated or safety-sensitive rules, record `jurisdiction` and `asOf` (YYYY-MM-DD date) and review the applicable primary source. Keep governing values and units in one sourced data table or rules module. Use synthetic scenarios and keep the scope and limits accessible in the release notes or credits.

For an external or fictional system, open the author's versioned rule pack and treat its
conditions and constraints as the source. Register it in
[`requirements.json.ruleSources`](../../kits/schemas/requirements.schema.json) with its ID, publisher,
URL or package-relative file, version or date, summary and `scope` (`public` or `private`).
Keep private tables outside the playable directory and use a private package.

## 2. Write the rule table

Keep the internal table in `design/knowledge.json` using the [schema](../../kits/schemas/knowledge.schema.json). Set `player` to the intended player. Write the `goal` as a decision that gets better over repeated play under a stated condition. Keep shipped `K` IDs stable across rewrites. Use one row per rule.

| Field | What to record |
| --- | --- |
| `id`, `kind`, `statement` | Stable ID such as `K1`. Use `skill` when a decision affects play and `fact` for context. State the condition and what follows in the real domain. |
| `sourceId`, `section`, `boundary`, `boundaryNote` | Cite the registered source and section, page, constraint ID or table column and choose `exact` (matches the source throughout the stated scope), `simplified` (name what was omitted and what causal relationship remains), or `fictionalised` (name the borrowed relationship and the invented value, behaviour or setting). Distinguish real parameters from game tuning. |
| `misconception`, `misconceptionSource` | Name the tempting move and the belief behind it. Prefer evidence from recurring practitioner errors, troubleshooting guides, field observations or incident reports. Write `hypothesised` until observation supports the guess. |
| `dependsOn`, `mechanic` | Reference only rules the decision needs, with `[]` for none. Describe the situation, the action on a world object, the rule's state change, the response players see and the result that state can change. |
| `verification` | For each deciding rule, name the state, replay or property test located by file and case name. |

Give players a low-cost encounter, then vary the cues or combine the rule with another constraint. Let players encounter prerequisites before a combined decision. Where the template has `design/levels.json`, link rule IDs in each relevant beat's `rules` list. Keep exact formulas and citations in design and QA. Put readable prompts and feedback at the place where they help the current action. For a larger game, assign the remaining rule families to jobs, builds, maps or encounters in the release milestones. Record the rule IDs and a representative scenario for each increment.

Check citations and local files with `node "$(ga where)/skills/ga-domain/rule-sources.mjs" <package>`.
Add `--public` when checking a release candidate.

## 3. Review what the game does

The [domain expert](../ga-roles/roles/domain-expert.md) checks the scope and source at clarify, the deciding transitions in the greybox, and the implemented outcomes in the slice. Hand over the rule IDs, citations, claimed boundaries and the actual cases to run.

- Check the source independently. Compare the rule's conditions, exceptions, units and effective date with the implementation. Confirm that the mistake is credible and that the player can see the cues needed to avoid it.
- For each deciding rule, run the normal action path on an ordinary case, an applicable boundary or exception, and the tempting error. Assert the deciding state and the ending or other meaningful consequence. Derive the expected results from the source or independently worked cases. [Verifier pattern](references/verification.md)
- Change one deciding rule in a test copy and replay the same seed and actions. Record the changed state and outcome. Run `npx ga verify <package> --only groundTruth` for the existing internal comparison between informed play and play that makes the tagged mistake. For author-defined rules, the same seed and actions should verify the changed constraint and its consequences. The policy comparison measures decisions for games with tagged skill rules.
- Record the build revision, rule IDs, evidence and any open source gap. Use this evidence for the existing check “Real rules decide the outcome.”

Use the same shared rules in the browser and the [headless environment](../../kits/schemas/game-api.md#headless-environment-required-for-verified-packages-version-1). State the agent capability in terms of decisions over a run. Build difficulty around those decisions, keep held-out cases separate, and expose only the evidence a player could see at that point.

See [worked rules from eight domains](references/examples.md) for bounded source claims, shortcuts and playable consequences. For a job or trade brief, [the profession map](references/professions.md) lists each role's shift, hand-offs and visible results.
