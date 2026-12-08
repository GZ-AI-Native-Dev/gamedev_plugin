export const W = 960;
export const H = 560;
export const reduced = matchMedia('(prefers-reduced-motion: reduce)');

export async function sample({ words, goal, setup, hitFile, images = {} }) {
  // The local workshop compares the same mounted scene with and without its motion preset.
  const workshop = parent !== window && new URLSearchParams(location.search).has('workshop');
  let demo;
  const still = () => reduced.matches || demo?.still() === true;
  const lang = document.documentElement.lang;
  const labels = words[lang] ?? words.en;
  const copy = lang === 'zh-CN'
    ? { sound: '声音', restart: '再玩一次' }
    : { sound: 'Sound', restart: 'Play again' };
  const canvas = document.querySelector('#stage');
  canvas.width = W;
  canvas.height = H;
  const tall = matchMedia('(max-aspect-ratio: 6/7)');
  const spill = [...document.querySelectorAll('.spill')].map((edge) => {
    edge.width = W;
    edge.height = 4;
    return edge.getContext('2d');
  });
  let copiedEdges = false;
  const heading = document.querySelector('h1');
  const score = document.querySelector('#score');
  const hint = document.querySelector('#hint');
  const result = document.querySelector('#result');
  const field = document.querySelector('#field');
  const restart = document.querySelector('#restart');
  const sound = document.querySelector('#sound');
  if (workshop) {
    document.body.dataset.workshop = '';
    sound.hidden = true;
    window.gaMotionDemo = {
      configure(options) {
        demo = options;
        document.body.toggleAttribute('data-motion-still', still());
      },
    };
  }
  const sprites = Object.fromEntries(await Promise.all(Object.entries(images).map(async ([key, file]) => {
    const image = new Image();
    image.src = `assets/style-${document.documentElement.dataset.pack}/${file}`;
    await image.decode();
    return [key, image];
  })));
  const audio = new Audio(hitFile);
  audio.preload = 'none';
  audio.volume = .36;
  let audible = false;
  let elapsed = 0;
  let last = 0;
  let seen = true;
  let count = 0;
  let done = false;
  let notice;
  heading.textContent = labels.title;
  hint.textContent = (workshop && labels.workshopHint) || labels.hint;
  sound.textContent = copy.sound;
  sound.setAttribute('aria-pressed', 'false');
  sound.addEventListener('click', () => {
    audible = !audible;
    sound.setAttribute('aria-pressed', String(audible));
    if (audible) play();
  });
  restart.textContent = copy.restart;
  restart.addEventListener('click', () => location.reload());
  const observer = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; });
  observer.observe(canvas);
  function play() {
    if (!audible) return;
    audio.currentTime = 0;
    void audio.play().catch(() => {});
  }
  function announce(text, tone = 'success') {
    clearTimeout(notice);
    result.hidden = false;
    result.textContent = text;
    result.dataset.tone = tone;
    if (!done) notice = setTimeout(() => { result.hidden = true; }, 1050);
  }
  function update() { score.textContent = labels.counter?.(count, goal) ?? `${count} / ${goal}`; }
  const api = {
    canvas, labels, field, sprites,
    get time() { return elapsed; },
    get reduced() { return still(); },
    get demo() { return demo; },
    workshop,
    button(name, x, y, action, { text = true, width, height } = {}) {
      const button = document.createElement('button');
      button.className = 'target';
      button.type = 'button';
      button.setAttribute('aria-label', name);
      if (width) button.style.width = `max(44px, ${width / W * 100}%)`;
      if (height) button.style.height = `max(44px, ${height / H * 100}%)`;
      if (text) {
        const label = document.createElement('span');
        label.textContent = name;
        button.append(label);
      }
      const index = field.childElementCount;
      button.addEventListener('click', () => {
        if (done) return;
        action();
        if (workshop) document.dispatchEvent(new CustomEvent('ga-motion-action', { detail: index }));
      });
      field.append(button);
      api.place(button, x, y);
      return button;
    },
    place(button, x, y) {
      button.style.left = x / W * 100 + '%';
      button.style.top = y / H * 100 + '%';
    },
    progress(n) {
      if (done) return;
      if (n > count) play();
      count = n;
      update();
      if (count === goal) {
        done = true;
        // Let the visible world event resolve before showing its result.
        setTimeout(() => {
          announce(labels.win);
          restart.hidden = workshop;
          document.body.dataset.complete = 'true';
        }, still() ? 0 : demo?.preset.settle ?? 470);
      }
    },
    hint(text) { hint.textContent = text; },
    miss(text) { announce(text, 'danger'); },
  };
  update();
  const render = await setup(api);
  function frame(now) {
    if (seen && !document.hidden) {
      elapsed += Math.min(50, last ? now - last : 0) / 1000;
      render(elapsed, still());
      if (tall.matches && !copiedEdges) {
        spill[0].drawImage(canvas, 0, 0, W, 1, 0, 0, W, 4);
        spill[1].drawImage(canvas, 0, H - 1, W, 1, 0, 0, W, 4);
        copiedEdges = true;
      }
      if (!document.body.dataset.ready) {
        document.body.dataset.ready = 'true';
        if (workshop) document.dispatchEvent(new Event('ga-motion-ready'));
      }
    }
    last = now;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
