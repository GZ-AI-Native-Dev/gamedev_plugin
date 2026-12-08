# 灯果小径 · Lanternfruit Run

暮色果园只剩一座灯台没亮。小车沿轨道采两颗灯果。第一颗会抬起挡路的横闸，第二颗到手后，灯台才让车驶上底座。闸杆落下时，碰到它的小车留在前一格。灯亮后可从原来的出生格再来一次。

Cross a dusk orchard and pick two lantern fruits. The first fruit raises the gate. The second lets the cart roll onto the lantern platform and light it. A lowered bar stops the cart one tile short. After lighting the lantern, retry from the starting tile.

## 整数像素画法

| 项 | 样本设定 |
| --- | --- |
| 画面与地图 | 标准 160×96 源像素，20×12 格。窄画幅裁为 144×96，视野横向少两格。世界轨道宽 36 格，一格 8×8 源像素。 |
| 接地与镜头 | 脚点在 `(8 × 列 + 4, 72)`。碰撞按逻辑列，移动每步一格。普通动效在 112 ms 内量化脚点，镜头跟整数绘制脚点并夹在地图范围内。远山由同一镜头偏移取整后做三分之一速视差。 |
| 图集 | 一张 320×320 的原始黑白图集，20×20 个 16×16 cell，无间距，编号从零开始。白像素作遮罩，运行时用色板着色。车的静止与脚步分别取 321 与 322、323，闸取 81，灯果取 41，枝叶取 13，灯罩取 53。地貌和建筑以原创整数矩形搭成。 |
| 色阶 | 世界最多 10 个不透明色，按 `pack.json` 色板取色，图集只提供轮廓。远景以天空 `#557A76`、中层 `#365854` 和地影 `#263837` 退后。脚线用 `#BB834C`，可采果和车身用最浅的 `#FFF1CC`。阻拦有低横杆和三条短线，采摘有空枝和三个亮点，结局有竖向灯束。 |
| 字号 | 英文标题用本地 Silkscreen 32 CSS px，窄屏取 24。中文标题按同字号使用设备 CJK 字体。正文、计数和普通控件 18 CSS px，矮预览才用 14。文字与按钮在 DOM，独立于 Canvas 缩放。按钮至少 44 CSS px 高，字体和界面没有横纵拉伸。 |

对照片段见[1-Bit Platformer Pack 作者发布页](https://opengameart.org/content/1-bit-platformer-pack) · [同一发布包的示例画面](https://opengameart.org/sites/default/files/sample_67.png)。用这些图检查低色阶下的边缘、中空轮廓和道具剪影。果园的格位、轨道、闸门反馈与灯台构图由本样本定义。

### 显示与触控

1. 采用 [DPI 缩放与点击坐标换算](../../../skills/ga-art-direction/references/retro-pixels.md#dpi缩放与输入)。本包把源高改成 96，使每一行可容纳完整的 8 px tile。起算时把布局盒四边向内取到设备整像素。可用宽度小于 320 设备像素时采用 144 px 的源宽，在 320 CSS px、DPR 1 的手机仍可保留 2 倍整数显示。
2. 从设备可用空间取完整倍率 `k = floor(min(可用宽 / 源宽, 可用高 / 96))`。可见 Canvas 的 backing 固定为 `源宽 × k, 96 × k`，CSS 尺寸各除以 DPR。居中放置的原点也取到整数设备像素。最后一次 `drawImage` 在可见 Canvas 上以 `imageSmoothingEnabled = false` 绘制。尺寸和 DPR 变化时重算。小于 1 倍空间时先隐藏画布，外侧控件可用。
3. 读取可见 Canvas 的实际 CSS 边界。点击分别除以显示宽高，乘源宽高并向下取整，再把上一帧实际使用的 `camera` 加回横坐标。网格移动使用这一个世界坐标；点在果轮廓上会先走到这棵果株，再采摘。触控也可按下方左右与采摘按钮。键盘用方向键和空格。角色轮廓的翻向和背景视差同样落在整数源像素上。
4. 普通模式落脚后保持状态，只让远处的云分段移动。系统减动把每一步直接放到终点格，停止云和步行动画。闸杆的位置、碰撞短线、果株的空枝、果数和亮灯均随规则即时更新。采摘和交付共用短接触声，由玩家开启。

## 同机位复验

从仓库根启动图鉴 `node harness/cli/ga.mjs styles --serve --lang zh-CN`。打开本包全屏样本；同一个生成目录也有 `chunky-8bit/en.html`。对需要离线缓存的主机按[样式包指南](../README.md#apply-a-pack)设置 `GA_STYLE_ASSET_CACHE`。用 `window.chunky8bit.sample()` 读取已呈现的镜头、源像素、DPR、CSS 边界、backing 大小及两个 backing 比。

| 时刻 | 操作 | 画面与状态 |
| --- | --- | --- |
| 出生与静止 | 打开后停半秒。 | 车在第 3 列，摄像机横偏移为 0，标题和计数在画面外。普通模式只有云动；减动的画面保持固定。 |
| 碰格线 | 从出生按右 9 次，跳过第 7 列的果株。 | 第 9 次撞到第 12 列，车在第 11 列。低横杆旁出现三条短线，计数仍为 0。 |
| 采收与滚动 | 左 4 次到第 7 列采摘。右行，经第 18 列后停一帧，再去第 22 列采摘。 | 第一株变空，横杆上升。用第 18 列附近检查连续滚动时地缝、脚点和点击命中。第二株变空后计数为 2。 |
| 交付与再试 | 向右走到第 32 列；点击再试。 | 灯罩亮起并伸出灯束。再试回到镜头原点、出生格、低横杆和两颗完整果实。 |

在 1280×800、390×844 的中英两页保存开屏，补一个滚动中段和一个亮灯结果。用同一套操作追加撞闸、320 CSS px 宽幅、分数 DPR 和系统减动的复验。每次记录 `sample()` 数值及远景、脚点和闸杆的读图结论。参照图与样本并列放进本地 QA。屏幕实测、A1/A8 和审批均待验证 (browser)。

## 版本与授权

- 图集采用 Kenney 的 2020-06-05 发布包，CC0-1.0。`pack.json` 指向与发布包内 `Tilemap/monochrome_tilemap_packed.png` 字节一致的[镜像 PNG](https://upload.wikimedia.org/wikipedia/commons/e/e8/1-bit_platformer_tilemap_packed.png)，CC0 全文采用 [SPDX 许可证文本 v3.26.0](https://github.com/spdx/license-list-data/blob/v3.26.0/text/CC0-1.0.txt)。
- [Silkscreen](https://fontsource.org/fonts/silkscreen/about) 采用 `@fontsource/silkscreen@5.3.0` 的 Latin 400 normal，OFL-1.1。[许可证](https://cdn.jsdelivr.net/npm/@fontsource/silkscreen@5.3.0/LICENSE)
- 接触声采用 Impact Sounds 1.0 的 `impactPlate_light_001.ogg`，CC0-1.0。使用镜像提交 `378269191f4219775f113d52dcf7ce7d5c810b5f`。[包内许可证](https://raw.githubusercontent.com/OmniTender-Systems/game-audio-assets/378269191f4219775f113d52dcf7ce7d5c810b5f/vendor/kenney/impact-sounds/License.txt)
- 在离屏画布上按源像素绘制，再按 DPR 设置可见画布的 backing。窗口尺寸或 DPR 变化后，复测像素对齐与触控命中。

图集、字体、接触声和许可证经原有安装器按 SHA-256 获取。源码目录只存清单、画法及样本源码。上游示例画面供对照，由参照链接打开。
