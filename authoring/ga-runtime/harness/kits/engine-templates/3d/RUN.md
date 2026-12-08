# Relay 09

From the Game-Anything checkout, run `node harness/cli/ga.mjs serve <game-dir>` and open the printed URL.
The game needs a browser with WebGL 2. The package serves its own engine files over HTTP.
Add `?lang=en` or `?lang=zh-CN` to choose the language.

Knock out the hovering scout with bolts. Advance down the lane into the keeper's dashed range
ring. When the keeper opens its plates and exposes its core, discharge your one pulse. Stand in
the inner relay ring until the mast rises. The brief at the bottom changes with the arena. The maintenance ramp on the left
leads to the raised deck. Approach the copper service hatch on the right to open a second route.

| Input | Action |
| --- | --- |
| W / S or ↑ / ↓ | Move forward / back |
| A / D | Strafe after the opening |
| ← / → | Turn after the opening |
| Space | Bolt |
| E | Pulse, while in range and charged |
| F | Operate the hatch within reach |
| C or ◈ | Switch between shoulder, cutaway and isometric views |
| X | Wait |
| Mouse or click the arena, then move mouse / click | Capture pointer, turn horizontally after the opening, fire |
| Esc | Release pointer lock |
| On-screen pad | The same actions. Tap for a tick or hold to repeat. |

Use × on a portrait bubble to skip the exchange.
The countdown starts on the first command. Restart replays the same seed. Use `?seed=23` for a
different scout pattern. Start in an overview with `?camera=diorama` or
`?camera=isometric`. Use `?quality=low` for a cheaper render. Use `?fast=1` for a harness-owned clock and immediate, single-tick commands.

# 09 号中继站

从 Game-Anything 仓库运行 `node harness/cli/ga.mjs serve <game-dir>`，打开终端显示的链接。
浏览器需要支持 WebGL 2。网址末尾加上 `?lang=zh-CN` 可切换为简体中文，`?lang=en` 为英文。

击落巡逻机，进入守卫的虚线感应圈。等护盾张开、核心露出时发射唯一一次脉冲。
留在中继站内圈，直到天线升起。左侧斜坡通往检修平台，靠近右侧铜色舱门可以开启第二条通路。场地状态会显示在底部。

| 操作 | 效果 |
| --- | --- |
| W / S 或 ↑ / ↓ | 前进 / 后退 |
| A / D | 开场后左右平移 |
| ← / → | 开场后左右转向 |
| 空格 | 射击 |
| E | 进入感应圈且有电时发射脉冲 |
| F | 靠近时开关舱门 |
| C 或 ◈ | 切换跟随、剖面和等距镜头 |
| X | 等待 |
| 点击「鼠标」或场地，再移动或点击鼠标 | 锁定指针，开场后水平转向，点击射击 |
| Esc | 解除指针锁定 |
| 屏幕按键 | 对应键盘操作，轻触走一步，按住连续操作 |

点击头像气泡上的 × 可跳过对话。
第一次下达指令后开始倒计时。「重来」使用同一种子。`?seed=23` 可更换巡逻路线。
`?fast=1` 由 harness 控制时钟，每条指令立即执行一步。

用 `?camera=diorama` 或 `?camera=isometric` 可直接进入全景镜头。`?quality=low` 可降低渲染分辨率。

## Traveler’s Lantern

Serve this template and open `/game/traverse/index.html?scene=room&lang=en` on
the same loopback origin. Cross Lantern Hall and climb the stairs to the lantern.
Switch to Pine Ridge at the top of the screen, or open
`/game/traverse/index.html?scene=slope&lang=en`. On the ridge, build speed on the
shelf and hold jump at the edge to cross the gap. Reach the lantern or retry after a fall.

| Desktop | Touch |
| --- | --- |
| WASD moves relative to the camera. | The left stick moves relative to the camera. |
| Hold Shift to run. | Hold Run while moving. |
| Hold Space to jump farther. | Hold Jump to jump farther. |
| Drag the scene to look around. | Swipe the scene to look around. |

Select 简体中文 or add `&lang=zh-CN` for Simplified Chinese. 两条路线可以在右上角切换。
山沟前按住奔跑，接近边缘时按住跳跃。两个场景共用同一套角色、镜头和运动规则。

## Data-driven genre template

Use the Balance the Load template in the [genre catalogue](../../genre-templates/README.md) for a data-driven 3D workshop with seeded loads, a first-minute tutorial, and a headless environment.
