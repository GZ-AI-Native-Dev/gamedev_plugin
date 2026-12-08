# 末班校样 · Night Proof

这是油画感、速写、照片拼贴共用的交互样例。[配方](../../references/painterly-and-collage.md)说明如何把做法搬到自己的场景。

## 运行

从本目录启动静态服务，访问 `http://127.0.0.1:8765/`。

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

- `?style=oil&lang=zh-CN` 打开油画版。`style` 也接受 `sketch` 和 `collage`，`lang=en` 切成英文。页内换画法保留正在检查的校样。
- 点两张样纸中的一张，再点右边手柄。偏上纹样能接上，偏下会留下断口。可以先换片再压。按 Tab 找实体目标，按 Enter 或空格执行。
- 拼贴版的「照片素材」里选「加载示例照片」，加载木纹和织布。再用「更换示例木纹」在两张木纹间切换。也可用两只文件选择框直接替换对应槽，支持 JPEG、PNG 和 WebP，每张最多 8 MiB。导入只在本地浏览器处理。默认先用绘制底材，已有照片保存在本次页面中。
- 图片加载后回到画面，在同一张纸样上换木纹，再按原位置操作。画面剪影、输入多边形和缝口图样来自同一组坐标。照片只换表面采样。
- 加上 `&still=1` 时冻结视差和动效，便于拍同一时相。`&cover=1` 只在检查态把一张纸签压到接缝上。

## 素材和出处

场景轮廓、燕纹、光场、笔刷图、笔触形状和代码均为本样例原创。点加载示例后会下载供方的 1K Diffuse JPEG，下表记录供方文件版本。也可从来源页下载同一版本，使用文件选择框加载。许可为 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) · [素材许可页](https://polyhaven.com/license)。

| 槽位 | 原始出处 | 版本 | 用法 |
| --- | --- | --- | --- |
| 木桌首选 | Rob Tuytel, Fine Grained Wood · [来源](https://polyhaven.com/a/fine_grained_wood) | `fine_grained_wood_col_1k.jpg`，MD5 `3db9decdde678e087e67ff99d30c0a73`，336,305 B | 暖棕桌面，保持木纹的长向 |
| 木桌替换 | Dimitrios Savva, Wood Table Large · [来源](https://polyhaven.com/a/wood_table_large) | `wood_table_large_diff_1k.jpg`，MD5 `4c1bf503c099a51ead8228656f0e9412`，672,000 B | 同一桌面槽，板缝作为可见的换图标记 |
| 台垫及剪层衬边 | colormass 摄影、Rico Cilliers 处理，Rough Linen · [来源](https://polyhaven.com/a/rough_linen) | `rough_linen_diff_1k.jpg`，MD5 `663db789fb075462b685c1f740e58930`，835,801 B | 灰青织物，台垫和纸片衬边同光向 |

参考作品用于看笔势、线重和切边，构图与曝光不同于样例。实际入板的同构图参考仍需评审选定。馆藏数字图像按 [开放获取条款](https://www.metmuseum.org/policies/image-resources)以 CC0 1.0 提供。

- 参考：Vincent van Gogh，《Shoes》，1888，1992.374。近看鞋缘与暖底的明度关系，再缩为缩略图看哪些边还在。 [馆藏原页](https://www.metmuseum.org/art/collection/search/436533)
- 参考：Eugène Delacroix，《Studies of Hands and Figures for the Salon du Roi, Palais Bourbon》，1833–38，2013.1135.28。看石墨如何用外轮廓立形，在内部保留较轻笔记。 [馆藏原页](https://www.metmuseum.org/art/collection/search/355648)
- 参考：《Album page with Poor Jo》，约 1902，2005.100.891，归于 George James Howard，含 Oscar Gustav Rejlander 的照片。看独立纸边在叠放后如何保留各自的材料身份。 [馆藏原页](https://www.metmuseum.org/art/collection/search/285655)

## 采样和判读

以下是后续实机步骤，状态为 **待验证 (browser)**。

1. 用三种画法各采桌面 1280×800 和手机 390×844 的中英开屏。将检查态选在同一上接点纸样，采正常与遮盖对应帧。定帧用 `still=1`，把指针移到空白处，两组使用同一输入方式和焦点状态。另采压印对准和错位各一张。拼贴的全部正式画证都加载木纹和布纹，再从相同检查态追加一张换木纹后的截图。
2. 把素材原页、截取区域和审核过的定帧配对保存。各画法的匹配板可以由独立许可参考或另画的独立对照稿构成，要求相似俯角、物件占屏、明度和彩色面积。错配板保留相近内容尺度，指定变动的媒介、色阶或材质密度。照片样本或馆藏图用于材质并列时在文件名注明，避免误放进量化板素材目录。
3. 运行以下命令两次，每次同一对待测帧，换板路径。命令从仓库根运行。参考板路径包含直接放置的 PNG/JPEG。真实包的 `ga verify` 画板规则见[配方](../../references/painterly-and-collage.md#对照与验收)。

```sh
node --input-type=module - "$BOARD_PATH" "$HEALTHY_FRAME" "$COVERED_FRAME" <<'JS'
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { compareArtImages } from './harness/cli/lib/artchecks.mjs';

const [boardDir, healthy, covered] = process.argv.slice(2);
const board = (await readdir(boardDir, { withFileTypes: true }))
  .filter(entry => entry.isFile() && /\.(png|jpe?g)$/i.test(entry.name))
  .map(entry => path.join(boardDir, entry.name)).sort();
const browser = await chromium.launch({ headless: true });
try {
  console.log(JSON.stringify(await compareArtImages(browser, board, [healthy, covered]), null, 2));
} finally {
  await browser.close();
}
JS
```

4. 每个视口和画法留一行，四列指标分别填正常和遮盖的输出及判断。让评审先找接缝和手柄，再看参照。记录原始判断和被遮住哪条线。换图后实际按原剪影内外，确认埋在照片下的纹理无法改变目标位置、读法和结果。

| 画法 / 视口 / 状态 | 画板版本、匹配理由 | A13 颜色下限、实测、判定 | A14 边缘目标、实测、提示 | 人工判断 |
| --- | --- | --- | --- | --- |
| 同一正常与遮盖帧 / 匹配板 | 待验证 (browser) | 待验证 (browser) | 待验证 (browser) | 待视觉评审 |
| 同一正常与遮盖帧 / 错配板 | 待验证 (browser) | 待验证 (browser) | 待验证 (browser) | 待视觉评审 |

本目录的单文件测试只验证共享状态、剪影投影、照片裁切和基础色对。该目录是技术样例，不是 `ga verify` 的游戏包。
