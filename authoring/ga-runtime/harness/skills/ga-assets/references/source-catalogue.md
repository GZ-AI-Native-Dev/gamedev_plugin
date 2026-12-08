# 开放资产来源目录

按游戏里物件实际占的像素选规格。俯视地块、室内动作道具、等距地面、立体材质和界面图标各用自己的尺寸与锚点。一处接缝、一个可操作物件和一条最长提示先进入切片，再扩大用量。来源图用来选材，游戏场景的布局、调色、角色和道具组合由自己的玩法决定。

## 按尺寸找发布项

| 家族与用途 | 源规格和首件样本 | 固定发布与署名 |
| --- | --- | --- |
| 农场作物状态 | 16×16。以作物图集首行第 2–6 列为状态样本，192×160 整图。先对齐根部再切状态，用同一土格搭接。 | 2018-09-09 发布 ZIP 和样本 SHA-256，留 **josehzz**，ZIP 中的 README 标 CC0。 [作物发布页](https://opengameart.org/content/farming-crops-16x16) |
| 农场外景模块 | 房舍、院地和围栏。32×32 正交格，320×128 无间隔整图。先取首行两个网格块和一个小件，验证边界能否拼成自家的院落。16×16 的同格外景可候选 Tiny Farm 1.0。 | 无间隔 Home Tile Set 以 2016-11-15 发布的 PNG 和 SHA-256 固定，作者标 CC0，留 **Chasersgaming**。Tiny Farm 的发布页标 CC0，归档字节待取，留 **Kenney**。 [院落模块发布页](https://opengameart.org/content/home-tile-set) · [16×16 备选发布页](https://kenney.nl/assets/tiny-farm) |
| 室内地面与陈设 | 16×16。160×112 整图，先抽原点旁两格及第一行第 8 格的小件，从房间里试地面连续性与遮挡。 | 2019-06-02 发布的 `minitileset.png`，按 SHA-256 固定，发布页标 CC0。保留作者所列 **Julie Damsgaard / Spring Spring / Spring Enterprises**。 [室内模块发布页](https://opengameart.org/content/interior-mini-tilesetsitting-inside-being-scared-of-people) |
| 高细节像素地形 | 32×32 正交格，512×224 整图。从第二行取中心和左右边块，拼 3×3 地面后试整数相机缩放。这个尺寸是此处的选材起点。 | 2016-07-05 发布的 `TileCollection.png`，按 SHA-256 固定，作者标 CC0，留 **g4mersylver**。 [高细节像素地形发布页](https://opengameart.org/content/nature-tilecollection-32x32) |
| 等距坡地与地面 | 64×32 地面菱形、64×48 源帧、一级高差 8 px。256×288 草地图集先抽首行两帧，按菱形中心放置，坡地实际落点另测。 | 2012-05-10 发布条目中的更新草地 PNG，按 SHA-256 固定，作者标 CC0，留 **Clint Bellanger**。 [等距地形发布页](https://lpc.opengameart.org/content/terrain-renderer) |
| 手机写实静态道具 | 一件木箱作可操作物，源为 1K glTF 加 BIN、三张 1024×1024 JPG。箱体与箱盖合计 5,176 三角面、两个 primitive。闭盖样本将二者合并成一个 primitive 再转内嵌 GLB。贴图降至 512 后，以手机上约 64–96 CSS px 投影宽检查留白、接地和板缝。 | `wooden_crate_02` 的 1K glTF 及四个依赖逐件锁 SHA-256，发布者标 CC0。留 **James Ray Cock**（建模）与 **Jurita Burger**（平面制作）。 [木箱发布页](https://polyhaven.com/a/wooden_crate_02) |
| 手机写实表面贴图 | 单个 1K 木板材质的 Diffuse、Normal GL、ARM。先转 512 方图，铺两块相邻地面确认接缝。一套三张 RGBA8 贴图的基级解码估算为 3 MiB，mipmap 另计。 | `wood_planks` 的三张 1K JPG 逐件锁 SHA-256，发布者标 CC0，留 **Amal Kumar**。 [木板发布页](https://polyhaven.com/a/wood_planks) |
| 通用手柄提示 | 48×27 RGBA PNG，先试 `generic_start_dark.png`。图标按屏幕尺度排版，紧邻本地化的操作名。实际绑定变更后同步换提示。触屏用游戏自己的可点控件。 | **Mr. Breakfast** 的发布库固定到 `b933eac1b6804c4e5bd25ed45a7dab1d8ce691bd`，带 CC0 原文。取通用 PNG，保留作者名。 [作者发布页](https://mrbreakfastsdelight.itch.io/mr-breakfasts-free-prompts) · [固定版本许可](https://github.com/mr-breakfast/mrbreakfasts_free_prompts/blob/b933eac1b6804c4e5bd25ed45a7dab1d8ce691bd/LICENSE) |
| 简体中文字体 | Regular OTF 8,331,336 B。用发布版简中区域子集作母本，按双语文案和运行时字符集转 WOFF2。手机上测试短按钮、长提示和数字混排。 | Noto Sans SC `Sans2.004`，提交 `523d033d6cb47f4a80c58a35753646f5c3608a78`，SIL OFL 1.1。保留源字体内嵌版权 **© 2014–2021 Adobe**、上游贡献署名和完整许可。 [发布项](https://github.com/notofonts/noto-cjk/releases/tag/Sans2.004) · [固定版本许可](https://github.com/notofonts/noto-cjk/blob/Sans2.004/LICENSE) |

## 取件与分发

1. 用发布页的附件、下载项或版本提交取得文件。用[逐件来源锁](../examples/source-catalogue/sources.lock.json)核对下载字节、SHA-256，以及 ZIP 中确切成员。相同文件名更换字节时重新审查发行项和许可。保留源页、取件日、原始摘要、作者和许可文本。具体命令见[样本配方](../examples/source-catalogue/README.md)。
2. CC0 的原文标题为 “CC0 1.0 Universal”。已选 CC0 源允许改编、商业使用和分发。署名按表留在游戏资产台账便于追溯。发布页截图、品牌标识和包内的其他组件逐项核对许可。写实源站的 CC0 覆盖下载资产，示例渲染图和站点内容适用其各自条款。 [CC0 原文](https://creativecommons.org/publicdomain/zero/1.0/legalcode.en) · [写实资产发布者许可](https://polyhaven.com/license)
3. OFL 1.1 §2 要求每份随包字体包含 “the above copyright notice and this license”。字体及子集保持 OFL，单独出售字体受 §1 约束。有保留字体名时按原文 §3 处理。示范对子集使用新家族名并保留原版权和作者信息。 [上游许可](https://github.com/notofonts/noto-cjk/blob/Sans2.004/LICENSE) · [OFL 子集 FAQ](https://openfontlicense.org/ofl-faq/#26-is-subsetting-a-webfont-considered-modification)
4. 用 `ga assets import` 处理透明图集、独立图标和 GLB。每个发布文件和可选降档版本进入 `game/assets/manifest.json`，注明来源。字体与独立贴图由工程工具处理，随后写入同一台账并用 `ga assets check` 核对。独立发布包随字体保留版权及完整 OFL，并在 `THIRD_PARTY_NOTICES.md` 记本游戏实际采用的资源、版本、作者、许可和改动。 [导入接口](import-recipes.md)

许可允许改编但对再分发另有约束的包留作参考。32×32 的 Pixel Art Top Down - Basic v1.2.3 的作者条款写明 “You may not redistribute it or resell it.” 此条不足以批准开放游戏包内可提取的素材。转码、压缩与重命名均保留原权利边界。 [Cainos 发布许可](https://cainos.itch.io/pixel-art-top-down-basic)

## 上机待验

在 1280×800 和 390×844 各用中英两种语言试玩，并补 320 px 窄屏。像素地面分别在移动相机和游戏内缩放下查漏光、串色、脚点漂移。写实件在正光和背光下检查法线方向、粗糙度和接地，测全场首载与绘制成本。文字检查真实最长文案、标点换行、动态字的回退、字框高度和按钮溢出。当前目录交付源字节证据和配方，实际可玩画面均为 **待验证 (browser)**。
