# Relay Yard

Serve this package with `npx ga serve .` or a static server, then open the printed URL.
Add `?lang=en` or `?lang=zh-CN` to choose the language.

- Tap the relay whose bridge lines up with the two fixed sockets. Talk to the keeper by tapping their speech icon.
- Drag open ground to pan. Scroll or use **− / +** to zoom. The crosshair returns to the active bay and the tile icon switches to a top-down map.
- Use × to skip portrait dialogue.
- Tab and Enter work on the controls. Restart appears when the run ends.

## Try the rendering paths

| Query | View |
|---|---|
| `?look=oxide` | Copper siding and oxidized contacts |
| `?look=midnight` | Dark navy steel with cyan signal light |
| `?look=newsprint` | Sandstock, rust cloth and thick contour ink |
| `?view=map` | Top-down projection |
| `?renderer=canvas` | Default `phaser` Canvas with baked lighting |
| `?renderer=webgl` | WebGL camera grading and bloom where supported |
| `?seed=17&fast=1` | Deterministic board and instant presentation |

The default look uses neutral values. Replace the material ramps, directional key, panel inks, outline,
and five-sample RGB lookup curve in `game/lookdev.js` when the new game's art bible is ready.

## Run the environment

`node harness/cli/lib/commands-env.mjs env <package-dir>` starts the local JSON Lines host from the harness.
The capability card in `ga.json` describes sequential spatial compatibility under a finite charge and
trip budget. Three difficulties tighten those budgets over the same 22-bay route. During play the
policy receives the active bay's contact geometry and available actions. At the end the contact
arrays are empty. Sealed relays and seed metadata stay in host snapshots. The environment verifies
episode outcomes from the same rules the browser uses.

# 继电站

在游戏包目录运行 `npx ga serve .`，打开终端显示的链接，也可以使用静态服务器。
在网址末尾加上 `?lang=zh-CN` 可切换为简体中文，`?lang=en` 为英文。

- 点击触点与两个插口对齐的继电器。点击站务员的对话图标即可交谈。
- 拖动空地平移视角，滚动滚轮或按 **− / +** 缩放。准星按钮回到当前接线位，方格按钮切换俯视地图。
- 点击 × 跳过头像对话。
- 使用 Tab 键切换控件，按 Enter 操作。游戏结束后可点击「重来」。

## 渲染和回放参数

| 参数 | 效果 |
| --- | --- |
| `?look=oxide` | 铜板和氧化触点 |
| `?look=midnight` | 深蓝钢材和青色信号灯 |
| `?look=newsprint` | 沙色纸面、锈红布料和粗墨线 |
| `?view=map` | 俯视地图 |
| `?renderer=canvas` | 默认使用 `phaser` Canvas，光照预先绘制 |
| `?renderer=webgl` | 浏览器支持时使用 WebGL 调色和辉光 |
| `?seed=17&fast=1` | 固定接线布局并跳过演出 |

## 启动无界面环境

从 harness 目录运行 `node harness/cli/lib/commands-env.mjs env <package-dir>`。三档难度沿用 22 个接线位，
逐步收紧电量和跳闸预算。策略在运行中能看到当前接线位的触点和可用操作。终局触点数组为空。
封闭继电器和种子仅保存在宿主快照中。验证器依据浏览器同一套规则判定成败。
