const copy = {
  en: { places: ['Pier', 'Channel', 'Docks', 'Breakwater', 'Delivered'], sail: 'Sail', wait: 'Wait', locale: '中文' },
  'zh-CN': { places: ['码头', '航道', '泊位', '防波堤', '送达'], sail: '开船', wait: '停泊', locale: 'English' },
};
const place = document.getElementById('place');
const sail = document.getElementById('sail');
const wait = document.getElementById('wait');
const locale = document.getElementById('locale');
const options = new URLSearchParams(location.search);
const seed = Number(options.get('seed')) || 17;
const leaks = { objects: [], audio: [] };
let audio;
let lang = options.get('lang') === 'zh-CN' ? 'zh-CN' : 'en';
let state;

function draw() {
  const text = copy[lang];
  document.documentElement.lang = lang;
  place.textContent = text.places[state.port];
  sail.textContent = text.sail;
  wait.textContent = text.wait;
  locale.textContent = text.locale;
  sail.disabled = wait.disabled = state.port === 4;
}

function move(id) {
  if (state.port === 4) return;
  state.moves++;
  if (id === 'sail') state.port++;
  draw();
}

sail.addEventListener('click', () => {
  audio ??= new AudioContext();
  const tone = audio.createOscillator();
  const volume = audio.createGain();
  tone.connect(volume).connect(audio.destination);
  volume.gain.value = 0;
  tone.start();
  tone.stop(audio.currentTime + .018);
  if (seed === 23) {
    // Keep scene objects, detached controls, listeners and ended audio nodes reachable across retries.
    const abandoned = document.createElement('button');
    const model = { cargo: new Float64Array(32000) };
    abandoned.addEventListener('click', () => model.cargo.length);
    leaks.objects.push({ abandoned, model });
    leaks.audio.push(tone, volume);
  } else {
    tone.onended = () => { tone.disconnect(); volume.disconnect(); };
  }
  move('sail');
});
wait.addEventListener('click', () => move('wait'));
locale.addEventListener('click', () => {
  lang = lang === 'en' ? 'zh-CN' : 'en';
  if (seed === 31) state.port = 0;
  if (seed === 37) {
    sessionStorage.setItem('harbor', JSON.stringify(state));
    const next = new URL(location.href);
    next.searchParams.set('lang', lang);
    location.href = next.href;
  } else draw();
});

window.__GA__ = {
  version: 1,
  reset(value) { state = { seed: value, port: 0, moves: 0 }; draw(); },
  state: () => ({ ...state }),
  status: () => state.port === 4 ? 'won' : 'playing',
  phase: () => state.port < 2 ? 'outbound' : 'arrival',
  legalActions: () => state.port === 4 ? [] : [{ id: 'sail' }, { id: 'wait', idle: true }],
  step: move,
  snapshot: () => ({ ...state }),
  restore(snapshot) {
    state = seed === 29 ? { ...snapshot, moves: snapshot.moves + 1 } : { ...snapshot };
    draw();
  },
};
window.__GA_SOAK__ = () => ({
  contentIds: [`harbor:${state.port}`],
  retainedObjects: { cargoModels: leaks.objects.length },
});
window.__GA__.reset(seed);
if (seed === 37 && sessionStorage.getItem('harbor')) {
  window.__GA__.restore(JSON.parse(sessionStorage.getItem('harbor')));
}
