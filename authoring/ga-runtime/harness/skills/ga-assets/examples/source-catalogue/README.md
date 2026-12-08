# 开放资产首件配方

[按尺寸选源](../../references/source-catalogue.md) · [逐件来源锁](sources.lock.json) · [导入接口](../../references/import-recipes.md)

从仓库根目录执行。源文件放在游戏包外，游戏包用独立的试验副本。下面的相对目录可替换。安装好的工作区可把 `node harness/cli/ga.mjs` 换成 `ga`。使用原样源文件的试验包选 `ga.json.art.line: "open"`，并先检查包里的 `design/art-import.json` 是否会自动改画。

## 取得源字节

按来源锁的 `files[].url` 下载到 `files[].path`，逐件核对长度和 SHA-256。没有 `url` 的项来自已核对的归档和指定成员，例如 `crops.png`。模型的贴图与 BIN 按相对路径存放，源 glTF 能从当前目录解析。不要用网页的预览图代替下载项。

```sh
example=harness/skills/ga-assets/examples/source-catalogue
source_dir=.ga-tmp/source-catalogue/source
pkg=.ga-tmp/source-catalogue/probe
mkdir -p "$source_dir"

# 示例只取农场项。更换最后一个参数可下载表中的其他 id。
python3 -B - "$example/sources.lock.json" "$source_dir" farm <<'PY'
import hashlib
import json
import sys
import urllib.request
from pathlib import Path
from zipfile import ZipFile

lock, folder, source_id = sys.argv[1:]
root = Path(folder)
source = next(row for row in json.loads(Path(lock).read_text())["sources"]
              if row["id"] == source_id)
for file in source["files"]:
    target = root / file["path"]
    if "url" in file:
        request = urllib.request.Request(file["url"], headers={"User-Agent": "Game-Anything"})
        with urllib.request.urlopen(request, timeout=30) as response:
            data = response.read(file["bytes"] + 1)
    else:
        with ZipFile(root / file["archive"]) as archive:
            with archive.open(file["member"]) as member:
                data = member.read(file["bytes"] + 1)
    if len(data) != file["bytes"] or hashlib.sha256(data).hexdigest() != file["sha256"]:
        raise SystemExit(f"源文件与来源锁不符：{file['path']}")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    print(f"OK {file['path']} {len(data)} B")
PY
```

## 图集和图标

| 来源锁 id | 输入 | 配方和用途 |
| --- | --- | --- |
| `farm` | `crops.png` | [农场作物](recipes/farm.json)。五格共享根部原点。根据轮廓辨认状态顺序并与实际规则对齐。图集的文件顺序就是样本帧编号。 |
| `farm-structures` | `farm-structures.png` | [院落模块](recipes/farm-structures.json)。取无间隔 32 px 网格。16 px 作物与 32 px 外景有不同的像素密度，组合前先确定哪套像素大小统领画面。 |
| `interior` | `interior.png` | [室内](recipes/interior.json)。两个网格块及一件透明小件。网格单元以左上对齐，小件以接地点对齐。 |
| `hi-bit` | `nature.png` | [32 px 高细节](recipes/hi-bit.json)。中心与两边。 |
| `isometric` | `iso.png` | [等距](recipes/isometric.json)。首行两个 64×48 帧共用 [32,24] 锚。地图网格按 64×32 地面投影步进，遮挡按世界落点排序。 |
| `controller` | `controller.png` | [手柄](recipes/controller.json)。用 `--kind sprite` 导入一个通用按键。 |

以下在 `pkg` 指向已有 `ga.json` 的试验游戏之后执行。其余 2D 样本同理，按锁提供作者、许可和发布 URL。

```sh
node harness/cli/ga.mjs assets import "$pkg" "$source_dir/crops.png" \
  --kind atlas --name farm-crops --recipe "$example/recipes/farm.json" \
  --license CC0-1.0 --author josehzz \
  --source-url https://opengameart.org/content/farming-crops-16x16 --json
node harness/cli/ga.mjs assets check "$pkg"
```

导入器把每帧裁到有效像素，外围加透明边。按输出 `size` 和 `pivot` 放置单帧，地图的逻辑步进用源格尺。像素格用整数相机位置与缩放，采样用 nearest。若运行时重新合图又需线性缩小，为每格做边缘颜色扩展，UV 指向内容区，并在实际最小缩放档查 mip 串色。裁剪输出的透明边只提供留白，线性合图需要自己的边缘处理。重新合图的发布文件也记台账。

## 写实模型和材质

先取来源锁 `model` 和 `texture`。以下用仓库依赖中的 `@gltf-transform/core` 与 `@gltf-transform/functions` 4.5.1（`MIT`）将箱和盖的同材质网格合并并内嵌进一个 GLB，同时用 `sharp` 0.35.6（Apache-2.0）把独立贴图转为 512×512 JPG。此配方用于闭盖静态道具。要做开盖动作则保留盖的节点，另选符合项目预算的素材或优化方案。GLB 的几何压缩与贴图降档在后续导入执行。 [GLB 工具链许可](https://github.com/donmccurdy/glTF-Transform/blob/v4.5.1/LICENSE.md) · [sharp 许可](https://github.com/lovell/sharp/blob/v0.35.6/LICENSE)

```sh
node --input-type=module - "$source_dir" <<'JS'
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { join as joinMeshes } from '@gltf-transform/functions';
import sharp from 'sharp';

const root = process.argv[2];
const io = new NodeIO();
const crate = await io.read(join(root, 'crate', 'wooden_crate_02_1k.gltf'));
await crate.transform(joinMeshes());
await io.write(join(root, 'crate.glb'), crate);

const output = join(root, 'wood-512');
await mkdir(output, { recursive: true });
for (const [map, quality] of [['diff', 82], ['nor_gl', 92], ['arm', 92]]) {
  await sharp(join(root, 'wood', `wood_planks_${map}_1k.jpg`))
    .resize(512, 512)
    .jpeg({ quality, chromaSubsampling: '4:4:4' })
    .toFile(join(output, `${map}.jpg`));
}
JS

node harness/cli/ga.mjs assets import "$pkg" "$source_dir/crate.glb" \
  --kind model --name wooden-crate --recipe "$example/recipes/model.json" \
  --license CC0-1.0 --author 'James Ray Cock, Jurita Burger' \
  --source-url https://polyhaven.com/a/wooden_crate_02 --json
node harness/cli/ga.mjs assets check "$pkg"
```

[模型配方](recipes/model.json)的起始试验预算是单 bundle 800,000 B、8,000 三角面、1 个基础 draw call 和 3 MiB 基级解码贴图。它和游戏预算共同存在时取较紧的一方。Meshopt 解码器随游戏采用并记许可。官方 1K 模型的原材质已连接法线和粗糙度/金属度通道。实际底面位置从导入的 `parts.json` bounds 与游戏尺度核对。多实例、影子、mipmap 和驱动开销在真机测。若手机仍吃紧，先试取消低贡献法线或改用较轻的模型，使用相同底面与碰撞尺寸复测。

独立木板 maps 在渲染器中将 Diffuse 当作 sRGB。Normal GL 与 ARM 按线性数据读，ARM 的 R/G/B 分别为 AO/粗糙度/金属度。先拿相邻两块地板扫光，检查方向与缝，再决定是否保留 Normal。256 版可用相同原图和流程转出，分别锁发布字节。单独材质与字体的台账示例见下文。

## 简中字体

先取来源锁 `cjk`。下例用 [fontTools 4.62.1，`MIT`](https://github.com/fonttools/fonttools/blob/4.62.1/LICENSE) 和 WOFF2 支持，需安装 `fonttools[woff]==4.62.1`。用实际游戏两套 locale 的 UI 字符串、数据生成的单位/标点和动态内容字符集替换 [试验文案](font-sample.txt)。实际允许任意名字输入时，保留合适的系统字体回退并测离线系统缺字。

```sh
python3 -B - "$source_dir" "$example/font-sample.txt" <<'PY'
import sys
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

root, sample = map(Path, sys.argv[1:])
text = sample.read_text(encoding="utf-8").replace("\n", "").replace("\r", "")
options = subset.Options(ignore_missing_unicodes=False)
options.layout_features = ["*"]
options.name_IDs = ["*"]
options.name_languages = ["*"]
font = TTFont(root / "cjk.otf", recalcTimestamp=False)
subsetter = subset.Subsetter(options=options)
subsetter.populate(text=text)
subsetter.subset(font)

family, postscript = "Game CJK Sample", "GameCJKSample-Regular"
names = {1: family, 3: "GameCJKSample-Regular-2.004",
         4: family + " Regular", 6: postscript}
for record in font["name"].names:
    if record.nameID in names:
        record.string = names[record.nameID]
cff = font["CFF "].cff
cff.fontNames[0] = postscript
top = cff.topDictIndex[0]
top.FamilyName = family
top.FullName = family + " Regular"
font.flavor = "woff2"
output = root / "game-cjk-sample.woff2"
font.save(output)
with TTFont(output) as built:
    missing = set(map(ord, text)) - built.getBestCmap().keys()
    if missing:
        raise SystemExit("缺字 " + " ".join(f"U+{code:04X}" for code in sorted(missing)))
    assert built['name'].getDebugName(1) == family
    assert built['name'].getDebugName(6) == postscript
    assert 'Adobe' in built['name'].getDebugName(0)
    assert 'Open Font License' in built['name'].getDebugName(13)
    print(f"{output.name}: {len(set(text))} characters, {output.stat().st_size} B")
PY
```

使用自己的 CSS 后备栈并设置 `lang="zh-CN"` 或 `lang="en"`。示范从 16 CSS px、`line-height: 1.5` 开始，动态内容容器允许增行。用长句测 390、320 px 屏宽和字体加载前后。记录行数、回退字形、焦点、触控热区与实际溢出结果。

## 单独发布文件的台账

把转码后的 JPG 和 WOFF2 复制到试验包的 `game/assets/`。按实际输出合并进资产台账的 `assets` 数组，并补 `sha256` 为发布文件摘要。材质每张表都需要独立条目。字体完整许可文本和版权可放在 `game/licenses/`，有明确随包路径。以下给出两条可填充的模板。

```json
[
  {
    "path": "materials/wood-diff.jpg",
    "kind": "texture",
    "source": {
      "kind": "pack",
      "license": "CC0-1.0",
      "author": "Amal Kumar",
      "url": "https://polyhaven.com/a/wood_planks"
    }
  },
  {
    "path": "fonts/game-cjk-sample.woff2",
    "kind": "font",
    "source": {
      "kind": "pack",
      "license": "OFL-1.1",
      "author": "Adobe and Noto CJK contributors",
      "url": "https://github.com/notofonts/noto-cjk/releases/tag/Sans2.004"
    }
  }
]
```

`ga assets check` 核对台账路径与文件，另外检查 PNG 头和像素尺寸等。字体字形、JPEG 解码、GLB 材质和运行时效果各有自己的验证。坏件的首个对照可用有 `.png` 后缀的非 PNG 文件。期望导入非零退出且台账保持原样。后续加真实 PNG 的空白帧、运行时纹理缺失和实际字体缺字分支。

准备全部来源和转码输出后，可运行单个无浏览器检查，核对源摘要、帧坐标、模型几何、转码贴图尺寸和字体/纹理台账。

```sh
GA_SOURCE_CATALOGUE_DIR="$source_dir" node --test "$example/source-catalogue.test.mjs"
```
