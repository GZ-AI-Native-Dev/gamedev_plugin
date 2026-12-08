# Switchyard

From the game package directory, run `npx ga serve .` and open the printed URL. A static web server serving `game/index.html` also works.
Add `?lang=en` or `?lang=zh-CN` to choose the language.

Collect four sparks and clear the yard without hitting a live barrier. Use the left and right arrow keys, A and D, or the on-screen buttons to steer. A quick reverse steer cuts recovery short. Space or Wait keeps the current lane once pending steering has cleared. Restart replays the same course.

# 道岔场

在游戏包目录运行 `npx ga serve .`，打开终端显示的链接。也可以用静态服务器打开
`game/index.html`。在网址末尾加上 `?lang=zh-CN` 可切换为简体中文，`?lang=en` 为英文。

收集四枚火花，避开会撞坏车辆的路障，驶过道岔场。用左右方向键、A 和 D 或屏幕按钮换道。
快速反打方向可以提前结束转向恢复。待执行的换道结束后，按空格键或点击「保持」可留在当前车道。
点击「重来」可重新挑战同一条路线。

## Action feel

Serve the harness source template at `harness/kits/engine-templates/realtime`, then open
`/feel-gallery/` for Bell Relay. **Watch a
round** plays the same input on both sides. **Play** starts a timed round.
Space strikes and E queues the echo. On touch, use the two move buttons.
Add `?play=1` to open a single stage. To start a new package based on that
stage, run `node feel-gallery/standalone.mjs <new-directory>` from this template.
Serve the new package and open `game/index.html`. Its manifest and rules also
expose timed action chaining to the headless environment.

| | Switchyard | Bell Relay |
| --- | --- | --- |
| Fixed input sampling | 100 ms | 20 ms |
| Legal follow-up | Reverse steer on recovery tick 1 | Echo after strike, on ringer-clock ticks 4–7 inclusive |
| Buffer | Latest direction through the next tick | Latest press through five more ringer ticks |
| Impact | 70 ms on the cart and contacted barrier | 80 ms on ringer, keeper and bell. Loader keeps delivering. |
| Hand-back | After stagger, or immediately on steering | `handback` at the end of strike or echo recovery |

Both browsers use `game/clock.js` for timestamped input and
`game/action-feel.js` for actor tracks and camera. Send contact IDs and
explicit actor owners from rules to the renderer with the fixed-step timestamp.
The camera returns to identity at the end of the action, and reset clears
transient cues. Reduced motion keeps the static hit mark. The gallery shares
one rules state across both views.

Run `node --test --test-concurrency=1 harness/cli/test/action-contract*.test.mjs` from
the repo root for timing boundaries, replay parity and the browser hand-back.

## Data-driven genre template

Use the Orchard Apple Sort template in the [genre catalogue](../../genre-templates/README.md) for a data-driven fixed-tick sorter with seeded fruit loads, a first-minute tutorial, and a headless environment.
