# 自家玩法复盘

在 Game-Anything 源码仓库根目录运行下面的命令。先选一种输入路线，重放首次动作、关键决策和结果，再决定要借哪段规则或演出。三个案例都使用发布游戏的普通开局 seed，通过与浏览器共用的规则走完整局。

| 玩法 ID | 首次动作与场景 | 关键决策与结果 | 源码与公开媒体 |
| --- | --- | --- | --- |
| `glider` · 滑翔追镜 | 在田野上空脱钩。点「起飞」进入飞行，按 W 或点「加速」提高目标速度，观察变升表。D 或「盘旋」加深坡度，A 或「改平」减小坡度。 | 趁变升表为正时在云下盘旋，用机翼倾斜和高度变化交代是否留在热气流。最后在机场着陆，或降落在外场。 | 规则 `games/glider/game/rules.js` · 输入与仪表 `games/glider/game/main.js` · 山谷 `games/glider/game/world.js` · 商店短片 `games/glider/store/play.gif` |
| `traffic` · 体素路口 | 点橡树街路口的主路箭头调整绿灯比例，点钟楼调周期。按 Enter、空格或点「运行」推进一段车流。 | 榆树街开通后调整绿灯起点，从小车接连穿过路口或在红灯前排起队读结果。运营到 09:00 看平均延误，连续两期堵出街区会提前结束。 | 规则 `games/traffic/game/rules.js` · 街上控件 `games/traffic/game/main.js` · 城镇 `games/traffic/game/city.js` · 焦带 `games/traffic/game/post.js` · 商店短片 `games/traffic/store/play.gif` |
| `harmony` · 街头乐队 | 点和弦垫或按其标注的键开奏。乐谱在舞台上方显示当前及随后两小节的旋律音，空格延续上个和弦。 | 在下一个重拍前给乐句选和弦。落到主和弦时看乐队和围观人群的反应，撞音时看失误反馈。演完后结算小费，人气归零会提前散场。 | 规则 `games/harmony/game/rules.js` · 节拍时钟与舞台 `games/harmony/game/main.js` · 音色 `games/harmony/game/audio.js` · 商店短片 `games/harmony/store/play.gif` |

## 当前构建的成败对照

同一行的两个分支共享 seed、前缀动作和决策时刻。到达决策帧后，胜支继续用游戏自带的 `agents/informed.mjs`，负支只执行空闲动作。决策帧可对照局部后果，终局也受后续操作影响。下表数字来自规则重放。

| ID · seed | 参数和对照点 | 胜支 | 负支 |
| --- | --- | --- | --- |
| `glider` · `1` | 第 1 飞行日。每步积分 2 秒飞行时间，正常页面每 250 ms 推进一步。加速步长 20 km/h，坡度档为 0°、30°、45°、60°，平飞失速基准 65 km/h。`faster` 后 `wait` 23 次，第 24 步变升表为 +2.56 m/s。 | `steeper`，再 `wait` 5 次。第 30 步 30° 盘旋，+1.42 m/s，高度 966.718 m。第 462 步到家。 | `wait` 6 次。第 30 步平飞，−3.13 m/s，高度 934.324 m。第 166 步外场降落。 |
| `traffic` · `1000` | 开局 60 秒周期。每期 10 分钟、最多调 3 次，周期每次改 10 秒，绿灯比例每次改 5 个百分点，相位差每次改 5 秒。第 3 期结束时榆树街开通，40 秒周期下其目标相位差为 14 秒（190 m 链路、50 km/h，行程时间取整）。 | `late-1, main-1, late-1, run`。第 4 期后榆树街相位差 10 秒，主路到达车辆 83% 遇绿。第 12 期通关，平均延误 15.8 秒/车。 | `early-1, main-1, early-1, run`。第 4 期后相位差 30 秒，主路到达车辆 14% 遇绿。第 9 期锁死，平均延误 28.3 秒/车。 |
| `harmony` · `1` | 常规演出三首基谱各 32 小节，速度依次为 72、80、86 BPM，四拍一小节，欺骗终止可插入 3 小节。`play-I, play-IV, play-V` 后，第四小节旋律落到主音。 | `play-I`。第四小节打成正格终止 `pac`，小费 3 → 9，人气 10；第 102 小节演完，589 小费达到 450 目标。 | `play-IV`。第四小节触发 `K2/K5/K3`，无终止、小费仍为 3、人气降到 9；第 17 小节人气归零散场。 |

## 出图和重放命令

| 用途 | 从仓库根目录执行 | 输出 |
| --- | --- | --- |
| 查当前构建 | `node harness/cli/ga.mjs build-id games/glider`，可换成 `traffic` 或 `harmony` | 版本和可玩文件摘要。 |
| 重放本页固定对照 | 运行下方代码块，对应使用 `glider`、`traffic`、`harmony` 参数。 | 开局、决策和终局的 JSON，每局动作均查合法性。 |
| 输出相同 seed 的场景帧 | 在下方 `node` 命令前加 `GA_EXAMPLE_OUT=.ga-tmp/worked-examples`。默认输出桌面英文，另用 `GA_EXAMPLE_LANG=zh-CN`、`GA_EXAMPLE_VIEW=phone` 补齐四种开屏。 | 写到 `$GA_EXAMPLE_OUT/<id>/`，每视口及语言各一张开屏、两张决策帧和两张终局。桌面 1280×800，手机 390×844。待验证 (browser)。 |
| 生成常规知情策略路径 | `node harness/cli/ga.mjs shots games/<id>`，在游戏副本上运行以保留旧素材。 | `qa/shots/path-*.png` 和 `path.json`。由 harness 自选知情策略轨迹及 seed。待验证 (browser)。 |
| 检查真实操作和声音 | `node harness/cli/ga.mjs serve games/<id>`，在输出地址末尾加 `?seed=<seed>&lang=<locale>`，滑翔用默认第 1 飞行日。 | 用实机控件操作。核对滑翔计时和触控、路口点击区域、和弦锁定与声音落拍。待验证 (browser)。 |

出图模式用 API 步进锁定规则时间，屏幕上的原生输入和声音另走 `serve`。将两个 `decision` 帧并排看机翼与变升表、榆树街到达车队、乐队和观众反应，再并排看两个 `result`。同目录的 `*-replay.json` 保留 seed、完整动作、构建摘要、语言和视口。

```sh
node --input-type=module - glider <<'JS'
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { loadEnv } from './harness/cli/lib/env.mjs';
import { playableIdentity } from './harness/cli/lib/blind.mjs';

const cases = {
  glider: [1, ['faster', ...Array(23).fill('wait')],
    ['steeper', ...Array(5).fill('wait')], Array(6).fill('wait')],
  traffic: [1000, ['main-0', 'main-0', 'cycle-down', 'run', 'cycle-down', 'main-0', 'run', 'run'],
    ['late-1', 'main-1', 'late-1', 'run'], ['early-1', 'main-1', 'early-1', 'run']],
  harmony: [1, ['play-I', 'play-IV', 'play-V'], ['play-I'], ['play-IV']],
};
const id = process.argv[2];
assert.ok(Object.hasOwn(cases, id), 'Choose glider, traffic or harmony');
const [seed, prefix, good, bad] = cases[id];
const dir = `games/${id}`;
const { act } = await import(`./${dir}/agents/informed.mjs`);
const env = await loadEnv(dir);
const api = env.api;
const build = playableIdentity(dir, env.manifest);
const metrics = {
  glider: (s) => ({ turn: s.turn, bankIndex: s.bank, targetSpeed: s.vt, height: s.h, vario: s.vario, ending: s.ending }),
  traffic: (s) => ({ period: s.period, cycle: s.cycle, oakShare: s.junctions[0].share, elmOffset: s.junctions[1].offset,
    elmGreenPercent: s.lastReport.find((r) => r.k === 1)?.wave, delay: s.avgDelay, reason: s.reason }),
  harmony: (s) => ({ bar: s.bar, hype: s.hype, tips: s.tips, cadence: s.played.at(-1)?.cadence, faults: s.lastFaults }),
}[id];
const runs = [];
try {
  for (const [outcome, branch] of [['won', good], ['lost', bad]]) {
    api.reset(seed);
    const trace = [];
    const apply = (action) => {
      assert.ok(api.legalActions().some(({ id }) => id === action), `Illegal action: ${action}`);
      assert.notEqual(api.step(action), false);
      trace.push(action);
    };
    const opening = metrics(api.state());
    apply(prefix[0]);
    const firstAction = { id: prefix[0], after: metrics(api.state()) };
    prefix.slice(1).forEach(apply);
    const before = metrics(api.state());
    branch.forEach(apply);
    const decision = metrics(api.state());
    const decisionStep = trace.length;
    while (api.status() === 'playing' && trace.length < 900) {
      const legal = api.legalActions();
      apply(outcome === 'won' ? act({ observation: env.observe(), legal }) : legal.find((a) => a.idle).id);
    }
    assert.equal(api.status(), outcome);
    const result = metrics(api.state());
    const record = { id, seed, build, outcome, opening, firstAction, before, decisionStep, decision, steps: trace.length, result };
    console.log(JSON.stringify(record));
    runs.push({ ...record, trace });
  }
} finally { env.close(); }

if (process.env.GA_EXAMPLE_OUT) {
  const { AGENT_SCRIPT, loadPackage, openBrowser, openGame, serve } = await import('./harness/cli/lib/runtime.mjs');
  const { writeFile } = await import('node:fs/promises');
  const out = path.join(process.env.GA_EXAMPLE_OUT, id);
  const view = process.env.GA_EXAMPLE_VIEW ?? 'desktop';
  const lang = process.env.GA_EXAMPLE_LANG ?? 'en';
  assert.ok(['desktop', 'phone'].includes(view) && ['en', 'zh-CN'].includes(lang));
  const viewport = view === 'phone' ? { width: 390, height: 844 } : { width: 1280, height: 800 };
  const pkg = loadPackage(dir);
  await mkdir(out, { recursive: true });
  const browser = await openBrowser(undefined, { manifest: pkg.manifest });
  try {
    const server = await serve(pkg.root);
    try {
      for (const run of runs) {
        const { context, page, apiReady, errors, readinessError } = await openGame(browser, pkg, server.base,
          { seed, viewport, lang, fast: false, injectAgent: false });
        try {
          assert.ok(apiReady, readinessError);
          const shot = (name) => page.screenshot({ path: path.join(out, `${view}-${lang}-${name}.png`) });
          await wait(500);
          if (run.outcome === 'won') await shot('first');
          await page.addScriptTag({ content: AGENT_SCRIPT });
          await page.evaluate((n) => window.__GA__.reset(n), seed);
          const play = (actions) => page.evaluate((ids) => {
            const game = window.__GA__;
            for (const id of ids) {
              if (game.status() !== 'playing' || game.step(id) === false) throw new Error(`Invalid replay step: ${id}`);
            }
            return game.status();
          }, actions);
          const readMetrics = async () => metrics(await page.evaluate(() => window.__GA__.state()));
          assert.equal(await play(run.trace.slice(0, run.decisionStep)), 'playing');
          assert.deepEqual(await readMetrics(), run.decision);
          await wait(500);
          await shot(`${run.outcome}-decision`);
          assert.equal(await play(run.trace.slice(run.decisionStep)), run.outcome);
          assert.deepEqual(await readMetrics(), run.result);
          await page.locator('#result').waitFor({ state: 'visible' });
          await shot(`${run.outcome}-result`);
          assert.deepEqual(errors, []);
        } finally { await context.close(); }
      }
      await writeFile(path.join(out, `${view}-${lang}-replay.json`), JSON.stringify({ viewport, lang, runs }, null, 2));
    } finally { await server.close(); }
  } finally { await browser.close(); }
}
JS
```
