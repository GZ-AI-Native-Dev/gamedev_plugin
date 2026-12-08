import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { generateContent, genres } from '../../skills/ga-production/content/generate.mjs';
import { contentKinds } from '../../skills/ga-production/content/schema.mjs';
import { validateContent } from '../../skills/ga-production/content/validate.mjs';

export { contentKinds, generateContent, genres, validateContent };

export const LEVEL_CATALOG = 'level-catalog';
export const MAP_COLUMNS = 8;
export const MAP_ROWS = 5;
const LEVEL_KINDS = ['teach', 'practise', 'test', 'twist', 'rest', 'climax'];
const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const text = (value) => typeof value === 'string' && Boolean(value.trim());
const coord = (value, limit) => Number.isInteger(value) && value >= 0 && value < limit;

export function lintLevelCatalog(catalog, { lang = 'en' } = {}) {
  const problems = [];
  const add = (en, zh) => problems.push(lang === 'zh-CN' ? zh : en);
  if (catalog?.version !== 1 || catalog?.kind !== LEVEL_CATALOG || !Array.isArray(catalog.levels) || !catalog.levels.length) {
    add('Use version 1 and kind "level-catalog", and add at least one level.',
      '请将 version 设为 1、kind 设为 "level-catalog"，并添加至少一关。');
    return { ok: false, problems };
  }
  const ids = new Set();
  let mainlineCount = 0;
  let previous;
  for (const [index, level] of catalog.levels.entries()) {
    const id = level?.id;
    const at = text(id) ? `[${id}]` : `[#${index + 1}]`;
    const issue = (en, zh) => add(`${at} ${en}`, `${at} ${zh}`);
    if (!idPattern.test(typeof id === 'string' ? id : '') || ids.has(id)) {
      issue('Give each level a different ID with lowercase letters, numbers, or hyphens.',
        '请为每关填写不同的 ID，只用小写字母、数字和连字符。');
    }
    ids.add(id);
    if (!LEVEL_KINDS.includes(level?.kind)) issue('Choose a level type.', '请选择关卡类型。');
    for (const key of ['titleKey', 'goalKey']) {
      if (!text(level?.[key])) issue(`Fill in the translation key ${key}.`, `请填写翻译键 ${key}。`);
    }
    const band = level?.intendedDifficulty;
    const validBand = Number.isInteger(band) && band >= 1 && band <= 5;
    if (!validBand) issue('Set difficulty to a whole number from 1 to 5.', '请将难度设为 1 到 5 的整数。');
    const optional = level?.optional === true;
    if (level?.optional !== undefined && typeof level.optional !== 'boolean') {
      issue('Set optional to true or false.', '请选择此关是否可跳过。');
    }
    if (!optional && ++mainlineCount === 1 && (level?.kind !== 'teach' || band > 2)) {
      issue('Make the first required level a safe introduction at difficulty 1 or 2.',
        '请把第一道必玩关设为安全开场，难度为 1 或 2。');
    }
    const concepts = level?.newConcepts;
    const limit = (!optional && mainlineCount <= 2) || level?.kind === 'teach' ? 1 : 2;
    if (!Array.isArray(concepts) || !concepts.every(text) || new Set(concepts).size !== concepts.length) {
      issue('List each new idea once in New ideas. Use an empty list if there are none.',
        '请在「新要点」中逐项填写，每个只写一次。没有时留空即可。');
    } else if (concepts.length > limit) {
      issue(limit === 1 ? 'Introduce at most one new idea here.' : 'Introduce at most two new ideas here.',
        limit === 1 ? '这一关最多引入一个新要点。' : '这一关最多引入两个新要点。');
    }
    if (!optional) {
      if (previous && validBand && band - previous.band > 2) {
        issue(`Difficulty jumps from ${previous.band} to ${band} after ${previous.at}. Add a step in between or lower this level's difficulty.`,
          `上一关 ${previous.at} 的难度为 ${previous.band}，这一关跳到了 ${band}。请加入过渡关，或降低这一关的难度。`);
      }
      previous = validBand ? { band, at } : null;
    }
    lintRoute(level, issue);
  }
  if (!mainlineCount) add('Add at least one required level.', '请添加至少一道必玩关。');
  return { ok: problems.length === 0, problems };
}

function lintRoute(level, issue) {
  if (!Array.isArray(level?.nodes) || !Array.isArray(level?.links)) {
    issue('Add a list of map points and a list of paths.', '请添加地图点位列表和路线列表。');
    return;
  }
  const paths = new Map();
  const cells = new Set();
  for (const node of level.nodes) {
    const id = node?.id;
    if (!idPattern.test(typeof id === 'string' ? id : '') || paths.has(id)) {
      issue('Give each map point a different ID with lowercase letters, numbers, or hyphens.',
        '请为每个地图点填写不同的 ID，只用小写字母、数字和连字符。');
      continue;
    }
    paths.set(id, new Set());
    if (!coord(node.x, MAP_COLUMNS) || !coord(node.y, MAP_ROWS)) {
      issue(`Move ${id} inside the ${MAP_COLUMNS} × ${MAP_ROWS} map.`, `请把 ${id} 移入 ${MAP_COLUMNS} × ${MAP_ROWS} 地图。`);
      continue;
    }
    const cell = node.x + ':' + node.y;
    if (cells.has(cell)) issue(`Move ${id} to an empty square.`, `请把 ${id} 移到空格。`);
    cells.add(cell);
  }
  for (const link of level.links) {
    if (!paths.has(link?.from) || !paths.has(link?.to)) {
      issue('Remove any path that points to a missing map point.', '请移除通向缺失点位的路线。');
      continue;
    }
    const { from, to } = link;
    if (from === to) issue(`Connect ${from} to a different point.`, `请把 ${from} 连到另一个点位。`);
    else if (paths.get(from).has(to)) issue(`Keep only one path from ${from} to ${to}.`, `从 ${from} 到 ${to} 只需保留一条路线。`);
    else paths.get(from).add(to);
  }
  if (!paths.has(level.start)) issue('Choose a start point on the map.', '请在地图上选一个起点。');
  if (!paths.has(level.goal)) issue('Choose a goal point on the map.', '请在地图上选一个终点。');
  if (!paths.has(level.start) || !paths.has(level.goal)) return;
  if (level.start === level.goal) {
    issue('Choose different start and goal points.', '请选择不同的起点和终点。');
    return;
  }
  const visited = new Set([level.start]);
  for (const from of visited) for (const to of paths.get(from)) visited.add(to);
  if (!visited.has(level.goal)) {
    issue(`Players cannot reach ${level.goal} from ${level.start}. Connect a path in that direction.`,
      `从 ${level.start} 到不了 ${level.goal}。请按这个方向接通路线。`);
  }
}

export function generateContentKind(genre, kind, seed) {
  requireKind(genre, kind);
  return generateContent(genre, seed)[kind];
}

export function validateContentKind(genre, kind, rows, context, options) {
  requireKind(genre, kind);
  return validateContent(genre, { ...context, [kind]: rows }, options);
}

function requireKind(genre, kind) {
  if (!contentKinds(genre).includes(kind)) throw new RangeError('Unknown content kind for ' + genre + ': ' + kind);
}

const usage = 'Usage: node harness/cli/lib/content.mjs generate <genre> <seed> [<kind>]\n' +
  '       node harness/cli/lib/content.mjs validate <genre> <pack.json> [<knowledge.json>]\n' +
  '       node harness/cli/lib/content.mjs lint <levels.json>\n' +
  'Genres: ' + genres.join(', ');
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));

function run([command, genre, input, extra, ...rest]) {
  if (command === undefined || command === 'help' || command === '--help') {
    console.log(usage);
    return;
  }
  if (command === 'lint' && genre && !input) {
    const { ok, problems } = lintLevelCatalog(json(genre));
    if (ok) console.log('PASS ' + genre);
    else {
      console.error('FAIL ' + genre + '\n' + problems.map((problem) => '- ' + problem).join('\n'));
      process.exitCode = 1;
    }
    return;
  }
  if (!genre || !input || rest.length) throw new Error(usage);
  if (command === 'generate') {
    if (!/^\d+$/.test(input)) throw new Error('Content seed must be an unsigned 32-bit integer');
    const seed = Number(input);
    const content = extra ? generateContentKind(genre, extra, seed) : generateContent(genre, seed);
    console.log(JSON.stringify(content, null, 2));
  } else if (command === 'validate') {
    const { ok, problems } = validateContent(genre, json(input), { knowledge: extra ? json(extra) : undefined });
    if (ok) console.log('PASS ' + genre + ' content');
    else {
      console.error('FAIL ' + genre + ' content\n' + problems.map((problem) => '- ' + problem).join('\n'));
      process.exitCode = 1;
    }
  } else throw new Error(usage);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fileURLToPath(pathToFileURL(process.argv[1]))) {
  try {
    run(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
