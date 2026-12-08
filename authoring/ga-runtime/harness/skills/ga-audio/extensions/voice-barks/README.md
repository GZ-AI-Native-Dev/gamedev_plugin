# 双语短语音与字幕 / Bilingual voice barks

《印版边沿》发生在一间手工印坊。梁禾掌印，许青扶纸。墨漫过定位线时，玩家可以先吸墨，也可以直接压印并看到纸边蹭脏。定位线、纸边状态、操作和结果都在场景里。字幕标出是谁发现了什么，并给两个人不同的说话节奏。

## 台词和演出

[lines.json](lines.json) 提供 8 个稳定台词 ID、16 份录音稿和对应字幕。每位角色在两种语言里都有常态、紧张、反应和结局各一句。

| ID | 说话人 | 时机 | 画面动作 |
| --- | --- | --- | --- |
| `liang.ready` | 梁禾 / Liang | 常态，纸角对线 | 指尖点定位线，纸角留在画面里 |
| `qing.ready` | 许青 / Qing | 常态，纸张摁稳 | 许青接话，扶纸的手落定 |
| `qing.ink` | 许青 / Qing | 紧张，墨靠近纸边 | 许青看向墨边，墨迹继续漫开 |
| `liang.hold` | 梁禾 / Liang | 紧张，墨越过定位线 | 梁禾抬掌挡住压柄，墨迹盖线 |
| `liang.blotted` | 梁禾 / Liang | 反应，边缘吸干 | 梁禾抬起吸墨纸，露出干净纸边 |
| `qing.guide` | 许青 / Qing | 反应，再次看到定位线 | 许青沿着露出的线扫一眼 |
| `liang.finished` | 梁禾 / Liang | 结局，干净印样揭晓 | 翻起纸角，露出完整边缘 |
| `qing.smudged` | 许青 / Qing | 结局，污边揭晓 | 许青看过污边，转身拿新纸 |

场景采用手势、视线和道具同步。上表每一行在该动作的揭示帧派发一次，字幕和声音使用同一个公开事件 ID。首版没有嘴形轨。之后如果给角色配嘴形，从最终录音标出可听首音、停顿和尾音，再锁同一语言、同一录音版本的演出。快进、取消和切语言时结束旧嘴形。没有可用录音时保留动作和字幕，让嘴部回到静止姿态。

字幕用两地自然说法保留同一事实。英文 `qing.smudged` 的录音稿说 “fresh paper”，短字幕用 “more paper” 缩短读屏，两者都说明要拿新纸再试。其余字幕沿用各语言录音稿。台词文字与说话人分行，正文目标每行最多 40 字符。字幕时长至少 1.5 秒，并按该语言的读速和实际声轨时长调整。正式场景给字号、底色留设置空间，在小屏实测字幕与控件的净空。说话人不在镜头时，用同一字幕条显示名字，避免把文字挂在错误对象上。

## 接入

[展示页](sample.html) 是一个轻量试听夹具，包含可操作的好坏两种结果以及静音、跳过、重试和中途换语言。用本地静态 HTTP 服务从仓库根提供文件后，访问 `/skills/ga-audio/extensions/voice-barks/sample.html?lang=en` 或加 `?lang=zh-CN`。默认字幕开启。测试音由代码生成，界面明确标为无对白。播放测试音需要混音器提供下文的取消接口。

1. 宿主从规则层读取已经揭示的状态，在渲染层把事件映射到稳定台词 ID。为每次实际发生的事件生成 occurrence ID，例如 `episodeIndex + '/' + event.sequence`。重复渲染沿用同一 ID。
2. 先按宿主的可信手势接入 `audio.bindUnlock(document, onReady)`。在 `onReady` 中按台词 ID、locale、录音版本预解码批准的本地短轨。用 `audio.load(url)`，加载完成后缓存 buffer。缺音、解码失败或声音尚未解锁时，本次即时显示字幕，录音准备好后供下次事件用。
3. 在揭示帧提交场景变化并调用 `cue`。字幕渲染用 `textContent`，以名字标记说话人，`aria-live="polite"`。带 Life kit 的游戏可把当前字幕绑定到项目的头像气泡和发言者头部投影，正常播放时仍用实际渲染发布 Life witness。保持一处屏幕朗读输出。
4. 选择始终由场景的玩家输入驱动。跳过走 `cancel('skip')`，离开、读档和重试走 `reset()`。静音或语音音量降到零时调用 `silence()`，字幕继续显示。换语言时更新文档语言和场景文本，再走 `setLocale(locale)`。当前字幕从同一 ID 重译并给足阅读时间，旧声轨停止。下一条使用新语言。
5. 语音独立走已有 `voice` 总线和压低背景的包络。现有 `audio.play(name, { bus: 'voice', buffer })` 只返回字幕字符串。可取消的短句接 `audio.playVoice(name, { buffer, caption: '' })`，该入口是待合入的混音器补丁。接口返回音频时钟上的 `at`、`end` 和可重复调用的 `stop()`。夹具在未带此入口的版本自动用字幕。

```js
import { createBarks, kitVoice } from './voice-barks/barks.mjs';

const key = (lineId, locale, revision) => JSON.stringify([lineId, locale, revision]);
const decoded = new Map();
const barks = createBarks({
  catalog,
  locale: currentLocale,
  render(item) {
    speaker.textContent = item?.speaker ?? '';
    subtitle.textContent = item?.text ?? '';
  },
  playVoice: kitVoice(audio, {
    getBuffer: ({ lineId, locale, recording }) =>
      decoded.get(key(lineId, locale, recording.revision)),
  }),
});

// approvedAssets 来自已核对的资产台账，url 为随包文件。
audio.bindUnlock(document, () => {
  for (const { lineId, locale, revision, url } of approvedAssets) {
    audio.load(url).then((buffer) => decoded.set(key(lineId, locale, revision), buffer))
      .catch((error) => recordAssetLoadError({ lineId, locale, revision, error }));
  }
});

// 由宿主的渲染回调接收刚刚揭示的公开事件。
function onReveal(event) {
  barks.cue(event.lineId, event.occurrenceId);
}
```

同一 occurrence 只消费一次。不同 occurrence 的同句冷却默认 2.2 秒，从首次接受该行起计。当前句内，优先级为常态、紧张、反应、结局，依次递增。高优先级发言抢占，低于或等于当前优先级的发言直接略过。一对需要听完的互答由场景在前句读完后派发第二个事件。缺音和声音关闭时走相同的事件选择，字幕计时和玩家操作各自独立。

正式混音沿用现有语音包络，音乐和环境声同时下降 7 dB，40 ms 进入、320 ms 恢复。语音量与背景包络各自独立。拟议取消接口用最多 12 ms 淡出当前语音，再开始替换句，重排语音压低包络，场景的结果音仍使用既有 stinger 总线和包络。参见 [音量与压低背景](../../references/mix-and-loudness.md)。

## 重录和许可

1. 以 `lineId + locale + recording.revision` 命名工作稿及导出，保留一份干声母带与无处理台词稿。方向字段给两种语言的演员同一场景意图，`targetMs` 给剪辑起点。录短句时前后留剪辑余量，导出时校对首辅音和尾音。
2. 修改录音稿、表演或嘴形对应关系时递增该语言的 `recording.revision`，清空旧导出引用，重新签收。字幕为了显示宽度而略缩时，保留录音稿，并逐句核对事实、可选动作和语气。
3. 取得真人表演者对录制、编辑和游戏内使用的明确同意，另核对离线副本及可移植包的公开再分发权。逐条填入 `performer`、`consent.status: "approved"`、`consent.recordId`、`licence.id`、`licence.redistributable: true` 与批准文件。凭证留在私有制作档案，随包台账使用可核对的引用和允许公开的署名。没有公开再分发权限时，保留文字分支。
4. 游戏资产台账记录批准的音频文件、版本、来源或自录记录、署名、许可与内容摘要。发布版本优先用宿主实测可解码的压缩格式，归档保留干声母带。见 [资产业务和音频导入](../../../ga-assets/references/import-recipes.md#audio)。
5. 首版全部 16 份录音为待录，真人声样和可移植声音来源均为空。台词和夹具代码采用[仓库 `MIT` 许可](../../../../../LICENSE)。测试音只用于走查混音器，分发包可以直接去掉试听开关并保留字幕路径。

## 试听与打点

见[正常播放与手机扬声器路线](listening.md)。置换台词以后，先走静音好坏结果，再检查抢话、失败回退和录音可懂度。

## 上线前复核

- 在同一条时间线上标出台词、字幕和动作，逐个核对三者的触发时机。
- 台词定稿后再录音。逐句核对字幕与演出，静音走完各条分支。
- 为语音单独标记压低背景声的起止点，再用目标设备试听音量恢复。
- 复核对话时，确认说话人清楚可辨，字幕字号可以调整。
