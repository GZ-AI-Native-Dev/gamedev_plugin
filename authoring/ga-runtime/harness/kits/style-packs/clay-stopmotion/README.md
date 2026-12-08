# 黏土定格 · Clay Stop-Motion

《轮到谁开窑》发生在一张陶坊小台上。三个圆头窑工站在自己的脚印里。点工作台前缘的任一个模子，把钥匙交给模子上写着名字的人。麦麦先拿钥匙，压三次后，最后接钥匙的人开窑。试着把最后一棒交给苔苔。

In *The Kiln Key*, three kiln keepers share a clay workbench. Tap either die to pass the key to the keeper named on it. Oat holds it first. Whoever receives the key on the third press fires the kiln. Try to make the final pass to Moss.

## 构图与材质 · Framing and materials

- 固定前侧上方的正交机位，三张脸横排，模子和接钥匙的托座在脸下方。用苔叶、压扁的帽檐和果梗区分三个轮廓。窑口、泥坯和试色块压在后景，手机裁掉两侧时仍保留三个人和两个模子。
- Start with a reusable, gently misshapen sphere and a rounded slab. Keep the deformation continuous across a UV seam. Leave the boot soles undeformed and seat each boot on the slab top. Keep the eyes and the turn marker clean.
- 烧制手感从高粗糙度、低浮雕和宽阔的明暗交界来。样本从粗糙度 `0.86`、金属度 `0`、凹凸 `0.026` 起调。一张 `128 × 128` 线性高度图供黏土面共享，三个局部指印留在手捏物件上。主光偏奶油色，底面用灰紫托住，保留暖色高光。
- Place a soft, transparent contact lobe beneath each boot and die. The six boot lobes share one `64 × 64` radial texture and stay on the board while shoulders move. Keep the shadow strongest under the sole. Inspect the facing edge and thumb dents in a fixed frame before tuning key or fill; lower the key first if lit faces lose their hue or relief.
- Porting this look to a game starts with the generated tokens and theme. Reuse the pack's camera, silhouette and material recipe, then set a canvas backing-buffer size for that game's actual viewport and device pixel ratio. The gallery scene uses the shared sample's `960 × 560` buffer.

## 轮换与接触 · Handoff and contact

Choose the left or right die to move one place around the three keepers. The two labels identify the actual recipients, including the wraparound at the ends. The score, destination mark and next name update when the press commits. The outgoing keeper dips a shoulder, the pressed die sinks and the key lands on the lit rest. The result names the recipient and offers a replay.

| Same event | Normal rhythm | Reduced motion |
| --- | --- | --- |
| Press accepted | New keeper and tally appear immediately. The press stays in two held poses. | The same keeper and tally update immediately. The die, shoulders and key settle on the first paint. |
| Key passes | Sample the key lift and travel every 83⅓ ms. It reaches the rest at about 333 ms. The hand finishes settling by 450 ms. | The key appears directly on the selected rest. Names, marker and soft contacts carry the handoff. |
| Third press | The kiln cue and final name appear immediately. The result card follows the gesture. | The same cue and result appear without the gesture or the card's entrance animation. |

Use actual input and render times when recording. Quantize the pose at about 12 fps. Leave game state, target labels, foot anchors, camera, and recorded timestamps on their original clocks. Avoid solving the contact illusion by translating an entire keeper between exposures.

## 同状态复核 · Matched review

1. 以同一个机位和尺寸打开两次样本。普通模式与系统减动模式都按左、右、左。接钥匙的人依次为苔苔、麦麦、苔苔。再用右、右、右读另一种结局。
2. Take the two openings at desktop `1280 × 800` and phone `390 × 844` in both `en` and `zh-CN`. For the normal/reduced pair, match press count, recipient, locale and viewport. Also compare the first paint after a press and the settled pose. Inspect the result alongside the opening for cropped names, blocked faces and legible tool labels.
3. In the local gallery, call `window.__GA_CLAY_SAMPLE__.startTrace()` before the route and retain `stopTrace()` after the result. Press `at` is the browser's monotonic time at acceptance. Paint `sampledAt` is when the pose was read and paint `at` is after render submission. Each paint records the keeper, exposure, motion mode, three projected roots and the independently projected sole and slab anchor for each boot, in CSS pixels. For review, keep the unrounded times and compute deltas from each accepted press.
4. **A8** · In a normal-motion opening or settled result, measure both on either side of a held exposure; the active keeper's silhouette should move over time. In the reduced run, check that the marker and all decisions still read with the viewport still. Use the existing art probe and record its timestamps and measured cells for an adapted game.
5. **A16** · Check the frame before input, the outgoing keeper's deepest dip and the first key landing. Compare each boot's sole and board anchor and each keeper's root across consecutive paints. Review the toe shadow at the same camera even if the projected points match. The key is a moving prop. Keep root checks on the keepers and verify the key separately at the two rests.
6. Probe a pale keeper, a dark sole and the key on the same frame. Check the outline first, then read the separation of the key and fill, then look at the linear bump relief and the width of the contact shadow. Repeat on a phone before changing the lights or material.

## 参照与许可 · References and provenance

The in-repository starting points are the rough clay and rounded primitives in the house clay study (`games/pharma/game/clay.js` in the repository) and the fixed miniature camera and soft grounding in [the recipe collection](../../../skills/ga-art-direction/references/code-art-recipes.md). The trio, kiln, dies, key, poses and rotation rule in this pack were authored for this sample.

Reference: Harold Halibut · Slow Bros. GmbH, 2024-04-16 release. The publisher's promotional still is CDN revision `1757956874`, item `ss_b87395ade1f30f93495a1b72013484f738b6a997`. The build of the still is undisclosed. Copyright Slow Bros. GmbH, visual reference only. Compare how broad light describes handmade forms and how props read against the miniature set. [Official release page](https://store.steampowered.com/app/924750/Harold_Halibut/) · [Publisher still](https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/924750/ss_b87395ade1f30f93495a1b72013484f738b6a997.1920x1080.jpg?t=1757956874)

- Review the silhouette first, then check the lighting and material data maps.
- The shared renderer is r187 (`MIT`). The manifest refers to the existing font pins at 5.3.0 (OFL-1.1), impact cue at 1.0 and mirror revision `378269191f4219775f113d52dcf7ce7d5c810b5f` (CC0-1.0), and palette texture at mirror revision `3694c6879e487c108f55677be7dd2ca75b07cc3b` (CC0-1.0). The latter supplies subtle intensity variation for the procedural thumb marks. [Manifest and exact pins](pack.json) · [Licence texts](../../../../THIRD_PARTY_NOTICES.md)
