import { moods } from '../moods.mjs';
import { composeMood } from '../compose.mjs';
import { createMoodPlayer, loadEffects, playEffect } from '../player.mjs';

const id = location.pathname.split('/').at(-1).replace(/\.html$/, '');
const mood = moods[id];
const main = document.querySelector('main');
const sources = await fetch('../sources.json').then(response => {
  if (!response.ok) throw new Error(`Source list request returned ${response.status}`);
  return response.json();
});
const selection = sources.moods[id];
const family = sources.families[selection.family];
const zh = new URLSearchParams(location.search).get('lang') === 'zh-CN';
const copy = zh
  ? { back: '全部音色', music: '配乐', effects: '音效', results: '结尾与升级', volume: '音量', play: '播放', stop: '停止',
    pressure: '紧张度', reduced: '简化音频', mute: '静音', select: '选择', confirm: '确认', blocked: '受阻',
    contact: '碰撞', win: '获胜', lose: '落败', level: '升级', idle: '点按播放或试听任一个音效。', preparing: '正在合成配乐…',
    playing: '播放中', ending: '乐句结束后播放尾声', standalone: '独立试听', missing: '使用合成替代音效' }
  : { back: 'All moods', music: 'Score', effects: 'Effects', results: 'Endings and level-up', volume: 'Volume', play: 'Play', stop: 'Stop',
    pressure: 'Pressure', reduced: 'Reduced audio', mute: 'Mute', select: 'Select', confirm: 'Confirm', blocked: 'Blocked',
    contact: 'Contact', win: 'Win', lose: 'Lose', level: 'Level up', idle: 'Play the score or try an individual cue.', preparing: 'Preparing the score…',
    playing: 'Playing', ending: 'Outro at the next bar', standalone: 'Cue preview', missing: 'Using synthesized fallback' };
const title = zh ? {
  cozy: '靠窗座位', tense: '窄线之间', playful: '口袋游行', eerie: '楼下的房间',
  heroic: '抬起跨梁', 'calm-focus': '清静工作台', 'retro-arcade': '多一条跑道', noir: '散场后',
}[id] : mood.title;
const translation = {
  cozy: '指弹旋律、翻页和布料声，短句换着结尾反复出现。',
  tense: '五拍继电器节奏、沉重的金属碰撞，最后一拍前留出空隙。',
  playful: '跳跃的玩具木琴和掉落声，后半段旋律向上走。',
  eerie: '微微走音的玻璃声、半音回应与近处的旧门轴。',
  heroic: '宽阔的四度、号角应答、鼓点和厚实的木料声。',
  'calm-focus': '稀疏的毡槌键声和轻微的木头、玻璃碰击。',
  'retro-arcade': '窄方波旋律、上行低音和双音开关声。',
  noir: '摇摆八分音符、小九和弦和近处的纸牌与筹码声。',
};
document.documentElement.lang = zh ? 'zh-CN' : 'en';
document.title = title;

main.innerHTML = `
  <a href="./index.html">${copy.back}</a>
  <h1>${title}</h1>
  <p>${zh ? translation[id] : mood.description}</p>
  <section aria-labelledby="score-heading">
    <h2 id="score-heading">${copy.music}</h2>
    <div class="controls">
      <button data-action="start">${copy.play}</button>
      <button data-action="stop" disabled>${copy.stop}</button>
      <label>${copy.pressure} <input data-pressure type="range" min="0" max="100" value="20"></label>
    </div>
    <p data-status role="status">${copy.idle}</p>
  </section>
  <section aria-labelledby="effects-heading">
    <h2 id="effects-heading">${copy.effects}</h2>
    <div class="controls">
      ${Object.keys(selection.effects).map(key => `<button data-effect="${key}">${copy[key]}</button>`).join('')}
    </div>
  </section>
  <section aria-labelledby="endings-heading">
    <h2 id="endings-heading">${copy.results}</h2>
    <div class="controls">
      <button data-result="level-up">${copy.level}</button>
      <button data-result="win">${copy.win}</button>
      <button data-result="lose">${copy.lose}</button>
    </div>
  </section>
  <section aria-labelledby="volume-heading">
    <h2 id="volume-heading">${copy.volume}</h2>
    <div class="controls">
      <button data-action="reduced" aria-pressed="false">${copy.reduced}</button>
      <button data-action="mute" aria-pressed="false">${copy.mute}</button>
      <label>${copy.volume} <input data-volume type="range" min="0" max="100" value="95"></label>
    </div>
  </section>
  <p><a href="../${family.licenseFile.path}">Source licence · ${family.license}</a></p>
`;
const storageKey = 'ga-audio-audition';
try {
  if (localStorage.getItem(storageKey) === null) {
    const previousKey = Object.keys(localStorage).find((key) => /^ga-[a-z]{2}\d{2}-audition$/u.test(key));
    if (previousKey) localStorage.setItem(storageKey, localStorage.getItem(previousKey));
  }
} catch { /* Storage may be disabled. */ }
const audio = GAAudio.create({ storageKey });
const select = (key) => main.querySelector(key);
const status = select('[data-status]');
const start = select('[data-action=start]');
const stop = select('[data-action=stop]');
const volume = select('[data-volume]');
const pressure = select('[data-pressure]');
const reduced = select('[data-action=reduced]');
const mute = select('[data-action=mute]');
volume.value = Math.round(Math.sqrt(audio.volumes().master) * 100);
reduced.setAttribute('aria-pressed', audio.reduced());
mute.setAttribute('aria-pressed', audio.muted());
let player, playerPromise, playing = false, effectsPromise, count = 0, revision = 0;

function prepareScore() {
  playerPromise ??= composeMood(Tone, mood, audio.context().sampleRate).then(value => {
    player = createMoodPlayer(audio, id, value);
    return player;
  }).catch(error => {
    playerPromise = undefined;
    throw error;
  });
  return playerPromise;
}

main.addEventListener('click', async ({ target }) => {
  const { action, effect, result } = target.dataset;
  try {
    if (action === 'mute') {
      mute.setAttribute('aria-pressed', audio.toggleMute());
    } else if (action === 'reduced') {
      audio.setReduced(!audio.reduced());
      reduced.setAttribute('aria-pressed', audio.reduced());
    } else if (action === 'stop') {
      revision++;
      player?.stop();
      playing = false;
      start.disabled = false;
      stop.disabled = true;
      status.textContent = copy.idle;
    } else if (action === 'start' || effect || result) {
      audio.unlock(); // Trusted click, before any asynchronous decoding or composition.
      if (effect) {
        effectsPromise ??= loadEffects(audio, selection);
        const { buffers, missing } = await effectsPromise;
        playEffect(audio, id, buffers, effect, { vary: false });
        status.textContent = missing.includes(effect) ? copy.missing : copy[effect];
        return;
      }
      if (action === 'start') {
        const request = ++revision;
        start.disabled = true;
        stop.disabled = false;
        status.textContent = copy.preparing;
        await prepareScore();
        if (request !== revision) return;
        audio.music.resetCeremonies();
        player.intensity(Number(pressure.value) / 100);
        player.start();
        playing = true;
        status.textContent = copy.playing;
      } else {
        await prepareScore();
        if (playing && result !== 'level-up') {
          player.finish(result, String(++count));
          status.textContent = copy.ending;
          playing = false;
        } else {
          player.stinger(result, String(++count), undefined, { replaceStinger: result !== 'level-up' });
          status.textContent = copy.standalone;
        }
      }
    }
  } catch (error) {
    status.textContent = error.message;
    start.disabled = false;
  }
});
volume.addEventListener('input', () => audio.setVolume('master', (Number(volume.value) / 100) ** 2));
pressure.addEventListener('input', () => player?.intensity(Number(pressure.value) / 100));
document.addEventListener('visibilitychange', () => {
  const context = audio.context();
  if (context) {
    if (document.hidden) context.suspend();
    else if (context.state === 'suspended') context.resume();
  }
});
