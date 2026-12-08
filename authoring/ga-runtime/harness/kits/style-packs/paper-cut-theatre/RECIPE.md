# 剪纸立体剧场 / Paper-Cut Theatre

「纸灯开场」是一间搁在桌上的折纸后台。点近处的朱色纸灯，管灯人把它提到身前。点舞台另一侧的灯座，管灯人把纸灯搬过去。灯落进六角槽，压下灯座的折脚，连杆带着背后的扇形折屏打开。观众能从同一镜头看见手指扣住提梁、双脚沿地板走近灯座，以及落灯后展开的纸片。

In *Lantern Cue*, the stagehand lifts a red lantern from a near bench and carries it to a folded stand. The lantern seats in a six-sided slot, pressing the stand down and opening a pleated backdrop through a visible linkage. Hand, lantern, footfalls and fold stay in one shot. The sample uses two object presses to complete one delivery.

## 场景参数

| 参数 | 样本值 | 换场景时怎么用 |
| --- | --- | --- |
| 纸台 | 960 × 560，正面固定视角 | 先摆地板、站位和两件可操作物，再布置外框和背景。背景有灰紫阴面，地面保留纸本色，朱色集中在纸灯与手边。 |
| 主光与层距 | 屏幕坐标向量 `(-0.6, -0.8)`，层距单位 7，切边 2.4 | 所有纸片把影和露出的切边投向右下。前后层的错面加深时增大投影位移，几个接触椭圆仍紧贴地面。 |
| 离地与脚点 | 起点 `(348,466)`，末端 `(570,410)`，角色缩到 0.89 | 道具以底脚排序，角色按当帧脚点排序，手持物就近跟随手。等待只动上身，行走时交替抬脚，抵达时两脚落定。 |
| 拿起与放入 | 提梁起点 `(412,377)`，落座 `(637,327)`，灯高 55 | 先画支撑面，再把可交互物摆进同一坐标。抬灯的手准确到达提梁，灯离台后与手共用坐标。落灯时手、提梁、座面同时对齐。 |
| 折纸接头 | 铰点 `(662,334)`，折扇角区间 `[-.35,-.22]` 展至 `[-1.18,.54]` 弧度，灯座下压 6 | 从同一铆点展开相邻纸面。脊线和阴面随角度成形。成对绘制下压的座面与灯底，灯座唇口最后覆盖灯底切边。 |
| 节奏 | 150 ms 接触并提灯，350 ms 持稳。搬运 480 ms 走完，640 ms 触座，960 ms 展开定格 | 物件接触触发一声可静音的干木声。减少动态模式直接显示相同的持灯、落座和开幕姿态。 |

`scene.mjs` 的 `theatre` 集中定义几何与两段动作的时间点。静态纸面、纸纹和外框各烘焙一次，逐帧只合成角色、道具和折屏。样本使用画廊已有的音量、结果和重玩控件。近景提示和触座后的开屏形状承担读图，独立的原生按钮承接触屏与键盘输入。桌面将标题放在台口横眉，操作说明放在底边。竖屏裁去侧翼，再把标题、说明和结果排到舞台外缘。两种语言的按钮有各自的无障碍名称。实际浏览器取景与避让待验证 (browser)。

做小型经营时，可用同一交接动作表现柜台的收货或摆货。做叙事时，可以用折屏的开合表现剧情结果，并保持角色到场、持物和离场状态一致。做解谜时，槽口、折线和支撑面可让玩家从场景判断物件的摆法和结果。

## 参考与许可

对照用的大都会艺术博物馆馆藏为 2014.776，约 1730–1756，公有领域。馆藏说明记载六层纸片以镂空窗口显露后方景深，可与样本的嵌套门框和错层边缘并列看。仅作对照。 [馆藏说明](https://www.metmuseum.org/art/collection/search/651671) · [馆藏图](https://images.metmuseum.org/CRDImages/dp/web-large/DP838061.jpg)

- 库内 `games/ecology/game/scene.js` 提供静态远景与活动层分离、按脚点排序的思路。工作台、灯座、管灯人及折屏由本样本的几何图形绘制。
- 窗内的两种树影使用同一套已有窗景 pin。镜像提交 `3694c6879e487c108f55677be7dd2ca75b07cc3b`，CC0-1.0，许可文本 pin 为 SPDX 许可列表 `v3.26.0` 的 `CC0-1.0.txt`。 [版本目录](https://github.com/shorepine/kenney/tree/3694c6879e487c108f55677be7dd2ca75b07cc3b/2d/Sketch%20Town) · [许可文本](https://raw.githubusercontent.com/spdx/license-list-data/v3.26.0/text/CC0-1.0.txt)
- 字体为 `@fontsource/fraunces@5.3.0` 的 Latin 600，OFL-1.1。中文使用浏览器的本地宋体类回退。 [许可文本](https://cdn.jsdelivr.net/npm/@fontsource/fraunces@5.3.0/LICENSE)
- 接触声为 Impact Sounds 1.0 的轻木声，镜像提交 `378269191f4219775f113d52dcf7ce7d5c810b5f`，CC0-1.0。 [原包许可](https://raw.githubusercontent.com/OmniTender-Systems/game-audio-assets/378269191f4219775f113d52dcf7ce7d5c810b5f/vendor/kenney/impact-sounds/License.txt)

`pack.json` 使用现有的 2.5D 安装合同和 SHA-256 pin。画廊读取样本场景，`ga init --style paper-cut-theatre` 给游戏装入同一套主题、令牌和许可 pin。
