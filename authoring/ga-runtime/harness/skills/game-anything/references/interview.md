# The kickoff interview

Send one message in the owner's language with at most eight questions. Each question offers a
marked recommendation. Wait for one reply, then freeze the contract and proceed. The first
playable slice and later owner feedback will test the choices made here.

An explicit unattended-build instruction permits a provisional slice before the reply.
Record the unanswered questions and mark the stated defaults `assumed: true` for that
build. Reconcile the contract against the first actual reply and keep owner play and
acceptance pending until the owner has played and responded.

## 1. Settle the decisions that shape the game

Read the prompt and any supplied references. Extract the owner's words and preserve them in
`brief.md`. Reuse decisions the owner already made. If an open decision has a cheap, reversible
answer, state it as a default. Ask when a reasonable alternative would change the build.

| Decision | What to settle | Default when inexpensive to assume |
|---|---|---|
| Domain scope | Choose the part of the domain and the rule boundaries that matter to play. | Keep the requested scope. Use a representative area in the first slice of a full game. |
| Players and age | Age band, solo or shared play, genre familiarity where it matters. | Solo general genre audience, adult unless the request implies another age band. |
| Genre template and refusals | The role, repeatable action, stakes, and genres or mechanics to avoid. Show a playable template that fits. | Choose a template whose actions already fit the domain's rules. |
| Reference and feel | Describe the genre, mechanism, decision and payoff that will anchor acceptance. Discuss any separate look or feel references the owner supplied. | Recommend a playable game from the matching genre teardown and keep shipped assets and layouts original. |
| Scale and time | Full release versus a self-contained small game, slice scope, and minutes per session. | One complete genre-appropriate loop in the slice. For a large domain, expand by playable content milestones. |
| Look | Offer playable style packs, “Surprise me,” and the option to bring an image. | Recommend one compatible pack with its open asset family. |
| Team | Show the recommended roles and tools with any choice that affects the build. | Use the team fitted to the genre, art and actual host tools. |
| Languages | Default language, additional locales, and where original-language content belongs. | Ship complete `zh-CN` and `en`, pick the initial language from the owner's brief, and support switching with `?lang=`. |
| Platform and input | Target device and viewport, required mouse, keyboard, touch, or controller support, and accessibility needs. | Desktop browser with mouse and keyboard, unless the genre or brief suggests another target. |
| RL capability | One named strategy skill an agent should improve through playing the same world. Ask which decision it should make better over an episode. | Name the skill implied by the central verb and identify an outcome that can measure it on held-out tasks. |

Use [activity first](../../ga-game-design/references/activity-first.md) to turn a vague topic into
2–3 one-line pitches for one question. Each option names a role, repeatable action, stakes and a
rule that changes the result. For fish, the default is fishing. The player picks water, depth and
bait, casts, feels the bite, and reels in the catch. An agent could improve at inferring habitat
from bites and missed casts under a limited bait budget. A source with the domain’s actual rules can anchor a larger game. Players discover those rules in the world and the strategies that work.

## 2. Choose and phrase the questions

Prioritize constraints that would invalidate a build. For incompatible instructions, quote both
and ask which to prioritize with a feasible recommended default. For accuracy-sensitive law, tax,
finance, medicine or safety, ask for jurisdiction, date and trusted sources. Confirm the version or jurisdiction of a named source when it changes the rules. When a reference
is attached, ask which aspect to carry over. When the audience or input needs are explicit, use
them to focus the question on what is still open.

For each remaining decision, give impact and uncertainty a score of 0–3. Ask about decisions with
impact × uncertainty ≥ 4 and break ties by cost to reverse. Within the eight-question cap, start
from audience, core play, session/device and look. Ask about the background references, languages and RL
capability when a default would change the result. Every other open slot gets a stated default.
**Always state the domain boundary.** Even when you ask nothing about it, state it as a `默认：` /
`Default:` line that names what is in and what is out (which species, which techniques, which
processes, which era), because the boundary decides the rules. A vague request ("石头", "a food
truck") gets the boundary as a question with 2–3 concrete options.

Use a numbered line for each question, with one question mark, followed by 2–4 concrete options.
Put the recommendation first and mark it `（默认）` or `(default)`. Give an own-words escape once
for the whole message. Put assumptions that need no reply on separate `默认：` or `Default:`
lines. Combine details only when they describe the same decision, such as touchscreen input on
a phone. The owner can answer by number and option letter or in their own words.

Before sending, check each decision against the prompt and the message. Write out the
remaining defaults as decisions, including the names of any excluded genres or a statement that
there are no extra exclusions. For a small fishing request, a suitable scope and time line is
`默认：范围只做两处淡水钓点，交付小体量完整游戏，每趟约 8 分钟。`

Useful question shapes, adapted to the actual brief:

- **Genre.** “哪种玩法最想反复玩，有哪个类型一定避开？” Recommend a concrete activity with
  a role, action and stake. Where the owner already committed to a genre, ask which moment or
  subgenre should carry the loop and what to avoid.
- **Look.** Start `ga styles --serve --lang zh-CN` or `--lang en` and include the printed
  gallery URL. Use `ga styles --question --engine <engine> --lang <locale> --gallery <URL>` to
  prepare the look question. Show the recommended pack and one suitable alternative, plus
  “Surprise me” and “Use my reference image”. The user can name any compatible pack in the gallery.
  If the user already picked a pack, reuse that choice and ask only about unresolved decisions.
  For an image, confirm the visible properties in this same message. Describe framing,
  silhouettes, materials or colour roles that can be seen.
- **Locales.** “哪种语言先显示？” Offer Simplified Chinese first or English first, both with
  full switching. Additional locales or original-language dialogue can be specified here.
- **Team.** Preview the team with `ga team <dir> --profile <draft-profile.json>`. Explain any
  meaningful choice in the same message. Save the confirmed plan with
  `ga team <dir> --plan --profile <confirmed-profile.json>`.
- **RL.** “What should the headless agent get better at over repeated runs?” Offer two decisions
  grounded in the core play. E.g. `(default) infer likely fish depth from bites and missed casts`
  or `choose where to move before the remaining bait runs out`. Keep the chosen measure in QA and
  the capability card, leaving the player HUD focused on fishing.

## 3. Freeze and trace the owner's reply

1. Record the original prompt in `brief.md` and `requirements.json.userWords` verbatim. Append
   `[clarify reply]` and the owner's reply verbatim. For option-letter answers, append
   `[options chosen]` and expand each selected option exactly as sent. Keep these blocks in the brief too.
2. Make each distinct owner answer traceable to one or more stable `R…` IDs with `source: "user"`,
   the precise `quote`, and testable `text`. This applies to restrictions and production constraints
   such as the slice scope as well as features. If a constraint cannot be met, preserve it and
   record the consequence and reason for the owner. Use `state` with a reproducible check,
   `visual` for what the review must see, and `play` for experienced behaviour.
3. Use the announced default for choices the owner omits in an actual reply or delegates
   with “你定 / you decide”. Keep the owner's words in the brief and use a `genre` or
   `harness` requirement with `assumed: true` for each chosen default.
   If accuracy cannot be confirmed, record the uncertainty and use a clearly fictionalized rule
   set when appropriate. Record unresolved conflicts and the assumption used. Ask no second
   kickoff round.
4. Save the pack choice exactly as the owner said it. For a delegated choice run
   `ga styles --deal --engine <engine>` once and record both the quote and the dealt pack.
   For an image, record the observed `dimension`, `style` and `colors` by role and run
   `ga styles --match <cues.json> --engine <engine>`. Keep the reference and the chosen
   overrides in the requirements. Pass the resulting ID to `ga init --style <id>`
   and record it in `ga.json` under `style.pack`.
   Tie the reference and art family to the art bible and asset provenance. Tie the locale
   requirement to locale tables and layout checks. Tie the RL capability to the capability card,
   tasks across difficulties, train and held-out splits, and a rules-based verifier. Describe
   the observable outcome for each. Use requirement source `domain` for rules that decide
   outcomes. Link their rule IDs to internal ablation.
5. Record the reference genre, mechanism, teardown path and comparison moment in
   `brief.md` under the [acceptance protocol](acceptance.md#agree-on-what-to-compare).
   Set `frozen: true`, run `npx ga spec-check <dir> --lint`, and summarize the pitch and consequential
   assumptions before proceeding. When feedback changes the agreement, preserve the previous
   contract, append the owner's exact words under a new heading such as `[round 01]`, and link
   changed or added requirements to that round.

For example, `两处淡水钓点；8 分钟一趟；不要卡牌` yields three traceable requirements: two
freshwater locations, a complete run in eight minutes, and fishing through actions on the water
and tackle. The genre refusal stays in the third requirement's text and exact quote. A kickoff
can pass the text benchmark and still need owner review of whether its questions were worth asking.
See [session acceptance](acceptance.md) and the
[interview benchmark](../../../../eval/interview/README.md).
