import { replaceFields } from './json-fields.js';
import { authoredMap, worldPreview } from './world.js';
import { language, localize, message, setLanguage, t } from './copy.js';
import { levelMap } from './level-map.js';

const $ = (id) => document.getElementById(id);
const element = (name, text) => Object.assign(document.createElement(name), { textContent: text });
const svg = (name, attributes) => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
};
const LEVELS = 'design/levels.json';
const CATALOG_PATH = 'game/data/levels.json';
const kinds = ['teach', 'practise', 'test', 'twist', 'rest', 'climax'];
const isCatalog = (doc) => doc.id === CATALOG_PATH || parse(doc.text)?.kind === 'level-catalog';
const documents = new Map();
let active, table, index = 0, reviewDraft, measurement, measuring = false, saving = false, testing = false, map;
const source = $('document-text');
const status = $('status');

async function api(route, draft, lang = language) {
  const response = await fetch('/api/' + route + (lang === 'en' ? '' : '?lang=' + lang), draft === undefined ? undefined : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(draft),
  });
  const data = await response.json();
  if (!response.ok && !data.problems) throw new Error(data.error ?? response.statusText);
  return data;
}

function parse(text) {
  try { return JSON.parse(text); } catch { return null; }
}
function values() {
  return parse(active?.text);
}
function tablePaths(data) {
  if (active.id === LEVELS) return {
    ...(Array.isArray(data?.beats) && { beats: ['beats'] }),
    ...(Array.isArray(data?.turnPressure?.checkpoints) && { checkpoints: ['turnPressure', 'checkpoints'] }),
  };
  if (isCatalog(active)) return Array.isArray(data?.levels) ? { levels: ['levels'] } : {};
  return Object.fromEntries(Object.entries(data ?? {})
    .filter(([, rows]) => Array.isArray(rows) && rows.every((row) => row && typeof row === 'object' && !Array.isArray(row)))
    .map(([key]) => [key, [key]]));
}
function recordsAt(data) {
  return tablePaths(data)[table]?.reduce((value, key) => value[key], data) ?? [];
}
function draft(doc = active) {
  return { id: doc.id, revision: doc.revision, text: doc.text };
}
function dirty(doc) {
  return doc.text !== (doc.saved ?? '');
}

function renderTabs() {
  $('documents').replaceChildren(...Array.from(documents.values(), (doc) => {
    const name = doc.id === LEVELS ? t('levelPlan') : isCatalog(doc) ? t('playableLevels') : doc.id.replace('game/data/', '');
    const button = element('button', name + (dirty(doc) ? ' •' : ''));
    button.type = 'button';
    button.title = doc.id;
    button.setAttribute('aria-current', String(doc === active));
    button.addEventListener('click', () => select(doc));
    return button;
  }));
}
function select(doc) {
  active = doc;
  table = undefined;
  index = 0;
  source.value = doc.text;
  $('source').open = !doc.text || !parse(doc.text);
  renderFileTitle();
  map.select();
  renderTabs();
  renderInspector();
  renderValidation();
  renderCurve();
  world.select();
  if (doc.validation?.text !== doc.text) scheduleValidation();
}

function renderFileTitle() {
  $('file-title').textContent = active.id === LEVELS ? t('levelPlan') : isCatalog(active) ? t('levelSettings') : active.id;
  $('file-title').title = active.id;
}

function problemItem(problem) {
  const translated = message(problem);
  const item = element('li', translated ?? t('legacyCheck'));
  if (translated === null) {
    const details = document.createElement('details');
    details.append(element('summary', t('details')), element('p', problem));
    item.append(details);
  }
  return item;
}

function renderValidation() {
  $('review').disabled = !dirty(active) || !active.validation?.ok || active.validation.text !== active.text;
  const list = $('problems');
  const pending = active.validation?.text !== active.text;
  const problems = pending ? [] : active.validation.problems;
  list.dataset.valid = String(!pending && !problems.length);
  list.replaceChildren(...(pending ? [element('li', t('checking'))] : problems.length ? problems.map(problemItem) : [element('li', t('valid'))]));
  status.textContent = t(dirty(active) ? 'draft' : 'saved');
  renderTest();
}
function scheduleValidation() {
  const doc = active;
  clearTimeout(doc.timer);
  const input = draft(doc);
  const lang = language;
  doc.timer = setTimeout(async () => {
    let result;
    try {
      result = await api('inspect', input, lang);
    } catch (error) {
      result = { ok: false, problems: [error.message] };
    }
    if (doc.text !== input.text || doc.revision !== input.revision || language !== lang) return;
    doc.validation = { ...result, text: input.text };
    if (doc === active) renderValidation();
  }, 230);
}
function update(text, { raw = false, fields = true } = {}) {
  if (active.text === text) return;
  const alreadyDirty = dirty(active);
  active.text = text;
  world.noteEdit(active.id, text);
  if (!raw) source.value = text;
  if (fields) renderInspector();
  renderCurve();
  if (dirty(active) !== alreadyDirty) renderTabs();
  renderValidation();
  scheduleValidation();
}

function choose(select, entries, chosen) {
  select.replaceChildren(...entries.map(([value, label]) => new Option(label, value)));
  select.value = chosen ?? '';
}
function setFields(patches, redraw = true) {
  const path = tablePaths(values())[table];
  const changes = Object.entries(patches).map(([key, value]) => ({ path: [...path, index, key], value }));
  update(replaceFields(active.text, changes), { fields: redraw });
}
const catalogKeys = ['id', 'kind', 'titleKey', 'goalKey', 'intendedDifficulty', 'newConcepts', 'optional'];
function field(key, value) {
  const label = element('label', t(key));
  let control;
  if (key === 'kind' && (table === 'beats' || table === 'levels')) {
    control = element('select', '');
    choose(control, kinds.map((kind) => [kind, t(kind === 'test' ? 'pressureKind' : kind)]), value);
  } else if (key === 'newConcepts' && Array.isArray(value)) {
    control = element('textarea', '');
    control.rows = 2;
    control.value = value.join('\n');
    control.placeholder = t('ideasHint');
  } else if (typeof value === 'boolean') {
    control = element('input', '');
    control.type = 'checkbox';
    control.checked = value;
  } else if (typeof value === 'number') {
    control = element('input', '');
    control.type = 'number';
    control.step = Number.isInteger(value) ? '1' : 'any';
    if (key === 'intendedDifficulty') {
      control.min = 1;
      control.max = 5;
    }
    control.value = value;
  } else if (typeof value === 'string' && key !== 'goal') {
    control = element('input', '');
    control.value = value;
  } else {
    control = element('textarea', '');
    control.value = typeof value === 'string' ? value : JSON.stringify(value);
    control.spellcheck = false;
  }
  control.addEventListener('change', () => {
    if (recordsAt(values())[index]?.[key] === undefined) return;
    let next;
    if (typeof value === 'number') {
      if (!Number.isFinite(control.valueAsNumber)) { control.value = value; return; }
      next = control.valueAsNumber;
    } else if (key === 'newConcepts' && Array.isArray(value)) {
      next = control.value.split('\n').map((line) => line.trim()).filter(Boolean);
    } else if (typeof value === 'boolean') next = control.checked;
    else if (typeof value === 'string') next = control.value;
    else {
      try { next = JSON.parse(control.value); } catch {
        control.setCustomValidity(t('validJson'));
        control.reportValidity();
        return;
      }
    }
    control.setCustomValidity('');
    // A focused field stays mounted. Only refresh selectors and the world/map after its value changes.
    setFields({ [key]: next }, false);
    refreshSelection();
  });
  control.addEventListener('input', () => control.setCustomValidity(''));
  label.append(control);
  return label;
}

function refreshSelection() {
  const data = values();
  const rows = recordsAt(data);
  choose($('records'), rows.map((row, i) => [i, row?.id ?? (row?.turn !== undefined ? t('turn', { n: row.turn }) : '#' + (i + 1))]), String(index));
  map.render(mapLevel());
  const target = worldSelection();
  renderMap(data?.terrainTiles, target?.kind === 'tile' ? rows[index] : null);
  world.update();
}

function renderInspector() {
  const data = values();
  const available = Object.keys(tablePaths(data));
  if (!available.includes(table)) { table = available[0]; index = 0; }
  const rows = recordsAt(data);
  index = Math.max(0, Math.min(index, rows.length - 1));
  const row = rows[index];
  $('record-controls').hidden = !available.length;
  $('record-copy').textContent = t(table === 'levels' ? 'level' : 'record');
  choose($('tables'), available.map((key) => [key, t(key)]), table);
  $('table-label').hidden = available.length <= 1;
  $('add').hidden = !['beats', 'checkpoints', 'levels'].includes(table);
  $('duplicate').disabled = !row || table === 'checkpoints';
  $('remove').disabled = !row;
  $('earlier').hidden = $('later').hidden = !['beats', 'levels'].includes(table);
  $('earlier').disabled = !index;
  $('later').disabled = index >= rows.length - 1;
  const keys = table === 'beats' ? ['id', 'kind', 'goal', 'intendedDifficulty', 'minutes', 'rules', 'newConcepts']
    : table === 'levels' ? catalogKeys : Object.keys(row ?? {});
  const fields = keys.filter((key) => Object.hasOwn(row ?? {}, key)).map((key) => field(key, row[key]));
  if (table === 'levels' && row && !Object.hasOwn(row, 'optional')) {
    const label = element('label', t('optional'));
    const control = element('input', '');
    control.type = 'checkbox';
    control.addEventListener('change', () => editRows((levels) => { levels[index].optional = control.checked; }));
    label.append(control);
    fields.push(label);
  }
  $('fields').replaceChildren(...fields);
  refreshSelection();
}

function editRows(edit) {
  const data = values();
  const rows = recordsAt(data);
  const path = tablePaths(data)[table];
  edit(rows);
  update(replaceFields(active.text, [{ path, value: rows }]));
  world.select();
}
$('tables').addEventListener('change', (event) => { table = event.target.value; index = 0; map.select(); renderInspector(); world.select(); });
$('records').addEventListener('change', (event) => { index = Number(event.target.value); map.select(); renderInspector(); world.select(); });
$('add').addEventListener('click', () => editRows((rows) => {
  if (table === 'checkpoints') {
    rows.push({ turn: (rows.at(-1)?.turn ?? -1) + 1, intendedDifficulty: 5 });
  } else if (table === 'levels') {
    const ids = new Set(rows.map((row) => row?.id));
    let number = rows.length + 1;
    while (ids.has('level-' + number)) number++;
    const id = 'level-' + number;
    rows.push({
      id, kind: rows.length ? 'practise' : 'teach', titleKey: '', goalKey: '',
      intendedDifficulty: rows.at(-1)?.intendedDifficulty ?? 1, newConcepts: [], optional: false,
      start: '', goal: '', nodes: [], links: [],
    });
  } else {
    const ids = new Set(rows.map((row) => row?.id));
    let number = rows.length + 1;
    while (ids.has('beat-' + number)) number++;
    rows.push({ id: 'beat-' + number, kind: 'practise', intendedDifficulty: 2, rules: [], newConcepts: [], goal: '' });
  }
  map.select();
  index = rows.length - 1;
}));
$('duplicate').addEventListener('click', () => editRows((rows) => {
  const copy = structuredClone(rows[index]);
  if (typeof copy.id === 'string') {
    const ids = new Set(rows.map((row) => row?.id));
    let count = 1;
    let id;
    do { id = copy.id + '-copy' + (count === 1 ? '' : '-' + count); count++; } while (ids.has(id));
    copy.id = id;
  }
  rows.splice(++index, 0, copy);
  map.select();
}));
$('remove').addEventListener('click', () => editRows((rows) => { rows.splice(index, 1); map.select(); }));
function shift(offset) {
  editRows((rows) => {
    const [row] = rows.splice(index, 1);
    index += offset;
    rows.splice(index, 0, row);
  });
}
$('earlier').addEventListener('click', () => shift(-1));
$('later').addEventListener('click', () => shift(1));
source.addEventListener('input', () => { map.select(); update(source.value, { raw: true }); world.select(); });

function mapLevel() {
  const level = table === 'levels' ? recordsAt(values())[index] : null;
  return Array.isArray(level?.nodes) && Array.isArray(level?.links) ? level : null;
}

function worldSelection() {
  const data = values();
  const row = recordsAt(data)[index];
  if (data?.genre === 'city-builder' && table === 'terrainTiles' && Number.isSafeInteger(row?.x) && Number.isSafeInteger(row?.y)) {
    return { kind: 'tile', preview: { id: row.id, x: row.x, y: row.y } };
  }
  if (data?.genre === 'rpg' && table === 'npcs' && typeof row?.region === 'string') {
    return { kind: 'region', preview: { id: row.id, region: row.region } };
  }
  return null;
}
function applyPoint(kind, point) {
  if (worldSelection()?.kind !== kind) return false;
  if (kind === 'tile' && Number.isSafeInteger(point?.x) && Number.isSafeInteger(point?.y)) {
    setFields({ x: point.x, y: point.y });
    return true;
  }
  if (kind === 'region' && typeof point?.region === 'string' && values().regions?.some?.((row) => row?.id === point.region)) {
    setFields({ region: point.region });
    return true;
  }
  return false;
}
const renderMap = authoredMap($('map-panel'), $('tile-map'), applyPoint);
const world = worldPreview({
  frame: $('world'), play: $('play'), place: $('place'), reload: $('reload-preview'),
  status: $('world-status'), selection: worldSelection, apply: applyPoint, cancel: () => $('place').focus(),
  onChange: renderTest,
});

function renderTest() {
  const button = $('test-draft');
  const valid = active?.validation?.ok && active.validation.text === active.text;
  button.disabled = !mapLevel() || !valid || testing || !world.canTest();
  const unsupported = world.draftSupported() === false;
  const note = $('test-note');
  const hasProblems = active?.validation?.text === active?.text && active?.validation?.problems.length;
  note.textContent = hasProblems ? t('fixDraft') : unsupported ? t('draftUnavailable') : '';
  $('test-info').hidden = !mapLevel() || !note.textContent;
  $('test-info').querySelector('a').hidden = !hasProblems;
}

$('test-draft').addEventListener('click', async () => {
  const input = { ...draft(), level: mapLevel().id };
  testing = true;
  renderTest();
  try {
    const result = await api('test-draft', input);
    if (active.id !== input.id || active.text !== input.text || mapLevel()?.id !== input.level) return;
    if (!result.ok) {
      active.validation = { ...result, text: input.text };
      renderValidation();
      return;
    }
    world.test({ ...input, catalog: result.catalog });
    $('world-status').focus();
  } catch (error) {
    $('world-status').textContent = message(error.message) ?? t('testError');
  } finally {
    testing = false;
    renderTest();
  }
});

function renderCurve() {
  $('curve-panel').hidden = active.id !== LEVELS;
  if (active.id !== LEVELS) return;
  const levels = values();
  const pressure = Object.hasOwn(levels ?? {}, 'turnPressure');
  const raw = pressure ? levels?.turnPressure?.checkpoints : levels?.beats;
  const points = (Array.isArray(raw) ? raw : []).map((row, i) => ({
    label: pressure ? t('turn', { n: row?.turn ?? '?' }) : row?.id || t('beat', { n: i + 1 }),
    identity: pressure ? row?.turn : row?.id,
    band: row?.intendedDifficulty,
  }));
  const current = measurement?.text === active.text ? measurement?.result : null;
  const byId = new Map((current?.details?.rows ?? []).map((row) => [pressure ? row.turn : row.id, row]));
  const chart = $('curve');
  chart.replaceChildren();
  const measuredLabel = t(pressure ? 'measuredPressure' : 'measuredMortality');
  const verdict = { PASS: 'pass', FAIL: 'fail', NOT_RUN: 'notRun' };
  $('curve-status').textContent = measuring ? t('running')
    : current ? (language === 'en' ? current.status + ' · ' + current.summary : t(verdict[current.status] ?? 'notRun'))
    : measurement?.text === active.text && measurement?.error ? message(measurement.error) ?? t('fixMeasure')
    : t(measurement ? 'remeasure' : 'plannedHint');
  $('curve-summary').hidden = !current || language === 'en';
  $('curve-summary-text').textContent = current?.summary ?? '';
  $('measure').disabled = measuring;
  if (!points.length) {
    chart.setAttribute('aria-label', t('noPoints'));
    $('curve-data').replaceChildren();
    return;
  }
  chart.setAttribute('aria-label', t('planned') + ' / ' + (current ? measuredLabel : t('noReplays')));
  function caption(x, y, text, className, anchor = 'start') {
    const node = svg('text', { x, y, class: className, 'text-anchor': anchor, 'font-size': 12, stroke: 'none' });
    node.textContent = text;
    chart.append(node);
  }
  caption(36, 13, t('planned'), 'curve-planned');
  if (current) caption(603, 13, measuredLabel, 'curve-measured', 'end');
  for (let band = 1; band <= 5; band++) {
    const y = 116 - (band - 1) * 22;
    chart.append(svg('line', { x1: 36, x2: 603, y1: y, y2: y, class: 'curve-guide' }));
    caption(24, y + 4, band, 'curve-planned', 'end');
    if (current && band % 2) caption(606, y + 4, (band - 1) * 25 + '%', 'curve-measured');
  }
  const turns = points.map(({ identity }) => identity);
  const timeScale = pressure && turns.length > 1 &&
    turns.every((turn, i) => Number.isSafeInteger(turn) && (!i || turn > turns[i - 1]));
  const xAt = (i) => {
    if (points.length === 1) return 319;
    const ratio = timeScale ? (turns[i] - turns[0]) / (turns.at(-1) - turns[0]) : i / (points.length - 1);
    return 36 + 567 * ratio;
  };
  function plot(getValue, name) {
    let prev = false;
    let line = '';
    const dots = [];
    for (const [i, point] of points.entries()) {
      const value = getValue(point);
      if (!Number.isFinite(value) || value < 0 || value > 1) { prev = false; continue; }
      const x = xAt(i);
      const y = 116 - value * 88;
      line += (prev ? 'L' : 'M') + x + ' ' + y;
      dots.push(svg('circle', { cx: x, cy: y, r: 3.5, class: name }));
      prev = true;
    }
    chart.append(svg('path', { d: line, class: name }), ...dots);
  }
  plot(({ band }) => (Number.isInteger(band) ? (band - 1) / 4 : null), 'curve-planned');
  if (current) plot(({ identity }) => byId.get(identity)?.measured, 'curve-measured');
  $('curve-data').replaceChildren(...points.map(({ label, identity, band }) => {
    const sample = byId.get(identity);
    const point = element('div', label);
    const measured = sample && Number.isFinite(sample.measured)
      ? ' · ' + Math.round(sample.measured * 100) + '% (' + t('entries', { n: sample.entered }) + ')'
      : current ? ' · ' + t('unmeasured') : '';
    point.append(element('small', t('band', { n: band ?? '?' }) + measured));
    return point;
  }));
}

$('reload-preview').addEventListener('click', () => {
  measurement = undefined;
  renderCurve();
});
$('measure').addEventListener('click', async () => {
  const input = draft();
  measuring = true;
  renderCurve();
  try {
    measurement = { text: input.text, result: await api('difficulty', input) };
  } catch (error) {
    measurement = { text: input.text, error: error.message };
  } finally {
    measuring = false;
    renderCurve();
  }
});

$('review').addEventListener('click', () => {
  reviewDraft = draft();
  $('diff-title').textContent = t('reviewFile', { file: reviewDraft.id });
  const lines = active.validation.diff.trimEnd().split('\n');
  $('diff').replaceChildren(...lines.map((line) => {
    const row = element('span', line);
    if (line.startsWith('+') && !line.startsWith('+++ ')) row.className = 'added';
    if (line.startsWith('-') && !line.startsWith('--- ')) row.className = 'removed';
    return row;
  }));
  $('save-status').textContent = '';
  $('save').disabled = false;
  $('diff-dialog').showModal();
});
$('close-diff').addEventListener('click', () => $('diff-dialog').close());
$('diff-dialog').addEventListener('cancel', (event) => { if (saving) event.preventDefault(); });
$('save').addEventListener('click', async () => {
  const input = reviewDraft;
  saving = true;
  $('close-diff').disabled = $('save').disabled = true;
  $('save-status').textContent = t('saving');
  try {
    const result = await api('save', input);
    if (!result.ok) throw new Error(result.problems.join(' · '));
    const doc = documents.get(input.id);
    doc.saved = input.text;
    if (input.id !== LEVELS) measurement = undefined;
    doc.revision = result.revision;
    doc.validation = { ok: true, problems: [], text: input.text };
    $('diff-dialog').close();
    renderTabs();
    renderValidation();
  } catch (error) {
    $('save-status').textContent = message(error.message) ?? t('saveError');
    $('save').disabled = false;
  } finally {
    saving = false;
    $('close-diff').disabled = false;
  }
});
window.addEventListener('beforeunload', (event) => {
  if ([...documents.values()].some(dirty)) event.preventDefault();
});

localize();
status.textContent = t('opening');
try {
  const state = await api('workspace');
  $('title').textContent = state.title;
  map = levelMap({ ...state.grid, edit: setFields });
  for (const { id, text, revision, problems } of state.documents) {
    documents.set(id, { id, saved: text, text: text ?? '', revision, validation: { text: text ?? '', problems, ok: !problems.length } });
  }
  $('workspace').hidden = false;
  select([...documents.values()].find(isCatalog) ?? documents.get(LEVELS));
  world.load(state.previewUrl);
  $('language').addEventListener('change', (event) => {
    setLanguage(event.target.value);
    const url = new URL(location.href);
    url.searchParams.set('lang', language);
    history.replaceState(null, '', url);
    localize();
    renderTabs();
    renderFileTitle();
    renderInspector();
    renderCurve();
    world.restart();
    for (const doc of documents.values()) doc.validation = undefined;
    renderValidation();
    scheduleValidation();
  });
} catch (error) {
  status.textContent = message(error.message) ?? t('workspaceError');
}
