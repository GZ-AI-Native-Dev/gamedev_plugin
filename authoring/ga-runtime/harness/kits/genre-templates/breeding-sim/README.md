# Breeding sim with order management

Fill four requests at a bench with ten slots. Choose one parent, then tap another to pair them. The first request wants an intermediate colour. A pure parent from each end guarantees it. The next requests ask for a recessive trait, a linked combination and a line that must also match when copied. Every pairing spends a week and needs an empty cradle.

| Rules and theme slug | Playable setting | Style pack |
| --- | --- | --- |
| `default` | **Lamplight Hatchery**. Hatch paper lanternlings for the customers on Maple Street. | Ink & Paper |
| `clockwork` | **Tin Chorus**. Couple spring-driven toys in a clockwork shop. | Cozy Pixel |
| `kites` | **Ridge Kite Post**. Combine folded patterns at the fairground. | Bold Comic |

```sh
node harness/cli/ga.mjs serve harness/kits/genre-templates/breeding-sim
node harness/kits/genre-templates/breeding-sim/materialize.mjs clockwork .ga-tmp/tin-chorus
node harness/kits/genre-templates/breeding-sim/materialize.mjs kites .ga-tmp/ridge-kite-post
node harness/cli/ga.mjs serve .ga-tmp/tin-chorus
node harness/cli/ga.mjs arena .ga-tmp/tin-chorus --split heldout --n 8
```

Use `?lang=en` or `?lang=zh-CN` to open in a language and `?seed=17` to replay the same season. The language switch preserves the current run. Escape pauses. Waiting, pairing and copying advance time through the same rules as the headless environment.

## Make a variant

Copy `theme.json` to `themes/<slug>/theme.json` and `rules/default.json` to `rules/<slug>.json`, then run the materializer with that slug and an unused destination. The same browser scene and policy run all settings.

- Set the title, setting, pack and per-order customers in `theme.json`. Fill both locale tables. `colour` names values 0–2, and `edge` and `height` name values 0–1 (recessive first). `art.scene` selects `lantern`, `clockwork` or `kite`; `art.colours` sets the three visible colour swatches. `art.stage` sets shadow, work surface, accent and highlight. The pack supplies palette roles, typography, borders and kit controls. Samples use the pack's preview styling and locally pinned font and licence.
- Set the fictional domain name and season rules in `rules/<slug>.json`. Set batch size, recombination chance (0–0.5), minimum clean test count, copies checked on delivery, strike limit, chore budget and deadline per order. Each order has seeded variants with their own target and starting stock. `want` lists colour, edge and height. Use `-1` for an unrestricted trait.
- Each stock entry has a six-bit string `c1 f1 c2 f2 t1 t2` written without spaces. The linked pairs are `c1 f1` and `c2 f2`. The third trait is separate. Optional `labels` encode the possible edge and height counts as bit masks, `phase` marks known coupling (1) or split (2), and `pedigree` records two visible parent phenotypes. The materializer checks that labels can describe the authored genome and that the two opening parents guarantee the tutorial's requested specimen.
- Keep the slot count, action IDs and four order IDs when re-theming. Headless difficulty 1–4 adds one order per tier. Use the opened package's [environment card](env-card.md) for the exact reward and split contract.

The tables are an authored game rulebook for fictional specimens. Checking a dominant line reduces risk. Delivery still samples the actual copies and can expose an incorrect assumption.

## Maintain

```sh
package=$(node harness/kits/genre-templates/breeding-sim/materialize.mjs --sync-default)
node harness/kits/genre-templates/breeding-sim/materialize.mjs --check
node "$package/build-rules.mjs" --check
node --test harness/kits/genre-templates/breeding-sim/rules.test.mjs
```

Edit the source rules in `rules/` and the view in `game/scene.js` and `game/scene.css`. Materialized copies embed the inputs in `game/data/`. Rebuild a copy's embedded rules with its local `build-rules.mjs` after editing that data. Run rule tests and browser verification again after changing a domain.
