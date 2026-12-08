import { makeDialogueBubble, makeDialogueVoice, showDialogueChoices } from './life/dialogue.js';

const qs = new URLSearchParams(location.search);
const locale = qs.get('lang') === 'zh-CN' ? 'zh-CN' : 'en';
const get = async (url) => (await fetch(url)).json();
const [table, casting] = await Promise.all([
  get(`i18n/${locale}.json`), get('data/dialogue-casting.json'),
]);
const t = (key) => table[key];
const find = (selector) => document.querySelector(selector);
const stage = find('main');
const choices = find('#choices');
const wait = find('#wait');
const speechToggle = find('#voice');

document.documentElement.lang = locale;
document.title = t('title');
wait.textContent = t('dialogue.wait');
find('#voice-label').textContent = t('dialogue.voice');

const bubble = makeDialogueBubble(find('#speech'), {
  t,
  voice: makeDialogueVoice({ casting }),
  portrait(canvas, speaker, expression) {
    canvas.dataset.expression = expression;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = speaker === 'jun' ? '#af624c' : '#d6ad68';
    ctx.fillRect(0, 0, 36, 36);
    ctx.fillStyle = '#302e23';
    ctx.fillRect(9, 12, 4, 3);
    ctx.fillRect(23, 12, 4, 3);
    ctx.fillRect(12, 24, 12, ['grin', 'smile'].includes(expression) ? 5 : 2);
  },
});
const rules = window.GAME_RULES;
const kernel = window.GAKernel(rules);
const api = kernel.api;
const dispatch = (id) => api.step(id);
wait.addEventListener('click', () => dispatch('wait'));
let lastScript = '';

kernel.on((event) => {
  const state = api.state();
  const script = rules.dialogue(state);
  const lineIds = script.lines.map(({ key }) => key).join(' ');
  if (event !== 'step' || lineIds !== lastScript) bubble.say(script.lines);
  lastScript = lineIds;
  stage.dataset.knot = state.knot;
  stage.dataset.slack = state.slack;
  const allowed = new Set(api.legalActions().map(({ id }) => id));
  showDialogueChoices(choices, script.choices.filter(({ id }) => allowed.has(id)), { t, dispatch });
  wait.hidden = !allowed.has('wait');
});

function draw() {
  const speaker = bubble.active && document.getElementById(bubble.active.speaker);
  const rect = speaker?.getBoundingClientRect();
  bubble.draw(rect && { x: rect.x + rect.width / 2, y: rect.y - 4 },
    { width: innerWidth, height: innerHeight }, locale, { voiced: speechToggle.checked });
  requestAnimationFrame(draw);
}

api.reset(Number(qs.get('seed')) || 1);
window.__GA__ = api;
draw();
