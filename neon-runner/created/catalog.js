const browse = document.querySelector('#browse');
const list = document.querySelector('#games');
const status = document.querySelector('#status');
const search = document.querySelector('#search');
const refreshButton = document.querySelector('#refresh');
const play = document.querySelector('#play');
const gameContainer = document.querySelector('#game');
const titleSlot = document.querySelector('#title');
const backButton = document.querySelector('#back');

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/i;
const NEON_RUSH = /neon[\s._-]*rush/i;
const COVER = './neon-rush-cover.png';
const ARTS = ['art-track', 'art-city', 'art-neon', 'art-mint'];

let entries = [];
let state = 'loading';
let opener = null;

function normalize(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (!SLUG.test(id) || !title) return null;
  return {
    id,
    title,
    description: typeof raw.description === 'string' ? raw.description.trim() : '',
  };
}

function setStatus(text, tone, clearable) {
  status.replaceChildren(document.createTextNode(text));
  status.dataset.tone = tone || '';
  if (!clearable) return;
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'link';
  clear.textContent = '清除搜索';
  clear.addEventListener('click', () => {
    search.value = '';
    render();
    search.focus();
  });
  status.append(clear);
}

function card(entry, index) {
  const article = document.createElement('article');
  article.className = 'card';

  const art = document.createElement('div');
  art.className = 'card-art';
  if (NEON_RUSH.test(entry.id + ' ' + entry.title)) {
    const image = document.createElement('img');
    image.src = COVER;
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    art.append(image);
  } else {
    art.classList.add(ARTS[index % ARTS.length]);
  }

  const body = document.createElement('div');
  body.className = 'card-body';
  const heading = document.createElement('h3');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'card-btn';
  button.textContent = entry.title;
  button.addEventListener('click', () => open(entry, button));
  heading.append(button);
  body.append(heading);
  if (entry.description) {
    const description = document.createElement('p');
    description.className = 'card-desc';
    description.textContent = entry.description;
    body.append(description);
  }
  const go = document.createElement('p');
  go.className = 'card-go';
  go.textContent = '开始游玩 →';
  body.append(go);

  article.append(art, body);
  return article;
}

function render() {
  const query = search.value.trim();
  const needle = query.toLowerCase();
  const visible = needle
    ? entries.filter(entry => entry.title.toLowerCase().includes(needle))
    : entries;
  list.replaceChildren(...visible.map(card));

  if (state === 'loading') setStatus('正在加载作品列表…');
  else if (state === 'error') setStatus('作品列表未加载，请点「刷新」重试。', 'error');
  else if (!entries.length) {
    setStatus('还没有作品。在 DSH 对话里输入 /make-game 加上游戏网址，发布后的作品会出现在这里。');
  } else if (!visible.length) {
    setStatus('没有标题包含「' + query + '」的作品。', '', true);
  } else {
    setStatus(query
      ? '匹配 ' + visible.length + ' / ' + entries.length + ' 款作品'
      : '共 ' + entries.length + ' 款作品', 'count');
  }
}

function open(entry, button) {
  const frame = document.createElement('iframe');
  frame.title = entry.title;
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.referrerPolicy = 'no-referrer';
  frame.src = './' + entry.id + '/index.html';
  gameContainer.replaceChildren(frame);
  titleSlot.textContent = entry.title;
  opener = button;
  browse.hidden = true;
  play.hidden = false;
  backButton.focus();
}

function close() {
  if (play.hidden) return;
  gameContainer.replaceChildren();
  play.hidden = true;
  browse.hidden = false;
  const target = opener && document.contains(opener) ? opener : refreshButton;
  opener = null;
  target.focus();
}

async function refresh() {
  state = 'loading';
  refreshButton.disabled = true;
  render();
  try {
    const result = await fetch('./games.json', { cache: 'no-store' });
    if (!result.ok) throw Error('catalog unavailable');
    const data = await result.json();
    if (!Array.isArray(data)) throw Error('catalog malformed');
    entries = data.map(normalize).filter(Boolean);
    state = 'ready';
  } catch {
    entries = [];
    state = 'error';
  }
  refreshButton.disabled = false;
  render();
}

refreshButton.addEventListener('click', refresh);
backButton.addEventListener('click', close);
search.addEventListener('input', render);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !play.hidden) close();
});

void refresh();
