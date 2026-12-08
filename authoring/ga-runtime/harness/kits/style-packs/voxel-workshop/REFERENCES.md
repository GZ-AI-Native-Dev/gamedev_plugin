# 体素工坊参考与素材

工坊采用浅木台面、稀疏砖块、敞口窑和抬高的订单架。构图以两台压模的左右对照开场，动作沿走料焦带进入窑口，再转向架子的空格或废料槽。验收时比较微缩尺度下相邻形状的分离度，以及受光顶面和侧面能否读出体积。画面并列待验证 (browser)。

参考：《The Touryst》的微缩块体轮廓与明暗面分离。Shin'en Multimedia 发行资料（2019-11-21）的 `screen_02.jpg` 版权保留，供评审观察。[官方资料](https://www.shinen.com/press/sheet.php?p=The_Touryst%28Switch%29) · [指定画面](https://www.shinen.com/press/The_Touryst%28Switch%29/images/screen_02.jpg)

## 资源台账

| 使用项 | 版本或固定修订 | 许可 | 用途 |
| --- | --- | --- | --- |
| Outfit Latin 600 | `@fontsource/outfit` 5.3.0 | OFL-1.1 | 英文标题与按钮，中文回退至系统中文字体 |
| Impact Sounds | 1.0。镜像修订 `378269191f4219775f113d52dcf7ce7d5c810b5f` | CC0-1.0 | `impactPlank_medium_001.ogg`，成品落架 |
| Fantasy Town Kit | 镜像固定修订 `3694c6879e487c108f55677be7dd2ca75b07cc3b` | CC0-1.0 | `lantern.glb`，依赖同一素材家族的 `Textures/colormap.png` |
| `three.js` 和随附加载器 | r187 | `MIT` | 已有 3D 模板 与图鉴运行时使用的正交相机、实例网格及 glTF 加载 |

字体、音效、灯和贴图使用仓库已有的七个 SHA-256 固定件，详见 [pack.json](pack.json)。每个资源条目记录原发布者、固定下载位置和许可文本。台面、压模、炉工、坯件和订单架由场景代码生成。

[字体详情](https://fontsource.org/fonts/outfit/about) · [音效发布页](https://kenney.nl/assets/impact-sounds) · [模型发布页](https://kenney.nl/assets/fantasy-town-kit?part=d3371052-f2b7-4dbd-85ac-4c5eab909878) · [渲染器许可](https://raw.githubusercontent.com/mrdoob/three.js/r187/LICENSE)

## 渲染与性能复测

- 沿用仓库 `games/traffic/game/city.js` 的批量立方体和 `games/traffic/game/post.js` 的焦带思路。工坊按材质拆批，亮框贴于工作台的接触平面。
- 用同一输入复测性能，记下设备、渲染提交、帧耗和待确认项。
- 用场景包围范围确定相机取景，画幅变化时重新计算正交投影。输入坐标用同一相机投影换算。
