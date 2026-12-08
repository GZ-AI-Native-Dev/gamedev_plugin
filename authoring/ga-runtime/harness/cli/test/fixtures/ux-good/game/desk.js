const main = document.querySelector('main');
const variant = document.documentElement.dataset.variant;
const oneActionTurn = document.documentElement.dataset.gaTurnBudget === '1';
const fast = new URLSearchParams(location.search).has('fast');
let state;
let dirty = true;
let feedbackAt = 0;

function reset() {
  state = { day: 1, usedSale: false, status: 'playing', resources: { confidence: 30, capital: 0 } };
  dirty = true;
  feedbackAt = 0;
}

function legalActions() {
  if (state.status !== 'playing') return [];
  const legal = [{ id: 'build' }, { id: 'wait', idle: true }];
  if (!state.usedSale) legal.push({ id: 'sell' });
  return legal;
}

function step(action) {
  const id = typeof action === 'string' ? action : action.id;
  if (!legalActions().some((entry) => entry.id === id)) return;
  if (id === 'build') state.resources.capital += 5;
  if (id !== 'build') state.resources.confidence -= 10;
  if (id === 'sell') {
    state.resources.capital += 5;
    state.usedSale = true;
  }
  if (state.resources.confidence <= 0) state.status = 'lost';
  else if (state.resources.capital >= 25) state.status = 'won';
  if (id === 'wait' || oneActionTurn) {
    state.day += variant === 'one-action-turn-wrong-clock' && state.status === 'won' ? 2 : 1;
    state.usedSale = false;
  }
  dirty = true;
}

const capital = '<span data-ga-delta="resources.capital" data-ga-value="+5">+5 capital</span>';
const confidence = '<span data-ga-delta="resources.confidence" data-ga-value="-10">−10 confidence</span>';
const falseConfidence = '<span data-ga-delta="resources.confidence" data-ga-value="-5">−5 confidence</span>';

function render() {
  const resources = state.resources;
  const danger = resources.confidence <= 10 && variant !== 'no-warning';
  const limit = variant === 'limit-and-cause' ? '' : oneActionTurn
    ? `<span data-ga-limit="1/1"${variant === 'one-action-turn-hidden' ? ' style="display: none"' : ''}>1/1</span>`
    : '<span data-ga-limit="1/1">1 left today</span>';
  const salePreview = variant === 'unpriced' ? '' : `<span data-ga-preview>${capital}${confidence}</span>`;
  const buildPreview = variant === 'unpriced' ? `<span data-ga-preview>${capital}${falseConfidence}</span>`
    : `<span data-ga-preview>${capital}</span>`;
  const sale = state.usedSale ? '<button disabled>Sold <span>0 left today</span></button>'
    : `<button data-ga-action="sell">Sell${salePreview}${limit}</button>`;
  const cause = variant === 'limit-and-cause' ? 'The desk closed.' : 'Confidence ran out.';
  main.innerHTML = `<h1 data-ga-hud="critical">Resource Desk</h1>
    <header>
      <div class="meter" data-ga-meter="resources.confidence" data-ga-min="0" data-ga-max="30"
           data-ga-threshold="0" data-ga-fail="below" data-ga-level="${danger ? 'danger' : 'ok'}">
        <span data-ga-meter-label>Confidence</span> ${resources.confidence} / 30
        ${danger ? '<strong data-ga-warning>About to run out</strong>' : ''}
      </div>
      <div class="meter" data-ga-meter="resources.capital" data-ga-min="0" data-ga-max="25">Capital ${resources.capital} / 25</div>
    </header>
    ${state.status === 'lost' ? `<p data-ga-cause>${cause}</p>` : ''}
    ${state.status === 'won' ? '<p>Desk funded.</p>' : ''}
    ${state.status === 'playing' ? `<nav>
      <button data-ga-action="build">Build${buildPreview}${oneActionTurn ? limit : ''}</button>
      <button data-ga-action="wait">Wait</button>
      ${sale}
    </nav>` : ''}
    <div id="intruder"></div>
    ${variant === 'canvas' ? '<canvas data-ga-world width="160" height="90"></canvas>' : ''}`;
  if (variant === 'legacy' || variant === 'canvas') {
    for (const el of document.querySelectorAll('*')) {
      for (const attr of el.getAttributeNames()) {
        if (attr.startsWith('data-ga-') && attr !== 'data-ga-action' && attr !== 'data-ga-world') el.removeAttribute(attr);
      }
    }
  }
  if (variant === 'canvas') {
    const context = main.querySelector('canvas').getContext('2d');
    context.fillStyle = '#231c16';
    context.fillRect(0, 0, 160, 90);
    context.fillStyle = '#d18d35';
    context.fillRect(0, 0, resources.capital * 4, 40);
    context.fillRect(0, 50, resources.confidence * 4, 40);
  }
}

main.addEventListener('click', (event) => {
  const target = event.target.closest('[data-ga-action]');
  if (!target) return;
  if (variant === 'slow' && !fast) feedbackAt = performance.now() + 180;
  step(target.dataset.gaAction);
});

function tick(time) {
  if (dirty && time >= feedbackAt) {
    render();
    dirty = false;
  }
  requestAnimationFrame(tick);
}

reset();
render();
dirty = false;
window.__GA__ = {
  version: 1, reset, step, legalActions,
  state: () => structuredClone(state),
  status: () => state.status,
  progress: () => state.resources.capital / 25,
  snapshot: () => structuredClone(state),
  restore: (snap) => {
    state = structuredClone(snap);
    dirty = true;
    feedbackAt = 0;
  },
  actionTags: () => [],
  phase: () => state.day <= 2 ? 'learn' : 'apply',
};
requestAnimationFrame(tick);
