import { lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { playableIdentity } from './blind.mjs';
import { isPackageBodyPath } from './package-layout.mjs';

const workflows = new URL('../../skills/ga-production/workflows/', import.meta.url);
const idPattern = /^[a-z0-9][a-z0-9_-]*$/i;
const placeholder = /\b(?:todo|tbd|tba|fixme|lorem(?: ipsum)?|coming soon|fill in later|insert here)\b|\[(?:placeholder|insert|fill in)[^\]]*\]|(?:待补(?:充)?|待填写|待定|占位文本)/iu;
const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });

function wordCount(markdown) {
  const prose = markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+|<[^>]*>/g, '');
  return Array.from(segmenter.segment(prose)).filter(({ isWordLike }) => isWordLike).length;
}

function sections(markdown) {
  const headings = new Map();
  let open = [];
  let fence;
  for (const line of markdown.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = undefined;
      continue;
    }
    if (fence) continue;
    const heading = line.match(/^ {0,3}(#{1,6})[ \t]+(.+?)[ \t]*$/);
    if (heading) {
      const [, marks, title] = heading;
      const name = title.replace(/^[0-9]+\.[ \t]+/, '').replace(/[ \t]+#+$/, '').trim();
      const section = { depth: marks.length, lines: [] };
      open = open.filter(({ depth }) => depth < section.depth);
      open.push(section);
      if (!headings.has(name)) headings.set(name, []);
      headings.get(name).push(section.lines);
    } else {
      for (const { lines } of open) lines.push(line);
    }
  }
  return headings;
}

const text = (value) => typeof value === 'string' && Boolean(value.trim()) && !placeholder.test(value);
const id = (value) => text(value) && idPattern.test(value);
const list = (value, predicate) => Array.isArray(value) && value.every(predicate);
const types = {
  id, text,
  texts: (value) => list(value, text),
  nonemptyTexts: (value) => list(value, text) && value.length > 0,
  ids: (value) => list(value, id),
  nonemptyIds: (value) => list(value, id) && value.length > 0,
  file: text,
  number: Number.isFinite,
  integer: Number.isSafeInteger,
  nonnegative: (value) => Number.isFinite(value) && value >= 0,
  positive: (value) => Number.isFinite(value) && value > 0,
  nonnegativeInt: (value) => Number.isSafeInteger(value) && value >= 0,
  positiveInt: (value) => Number.isSafeInteger(value) && value > 0,
  difficulty: (value) => Number.isInteger(value) && value >= 1 && value <= 5,
};

function inside(root, file) {
  const relative = path.relative(root, file);
  return relative && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function packageFile(root, relative) {
  const candidate = path.resolve(root, relative);
  if (!inside(root, candidate)) throw new Error('path must be inside the package');
  const resolved = realpathSync(candidate);
  if (!inside(root, resolved)) throw new Error('path must resolve inside the package');
  const stat = statSync(resolved);
  if (!stat.isFile() || !stat.size) throw new Error('expected a nonempty file');
  return resolved;
}

function checkDocument(relative, body, headings, problems, minWords = 0) {
  if (placeholder.test(body)) problems.push(`${relative}: contains placeholder text`);
  if (minWords && wordCount(body) < minWords) problems.push(`${relative}: needs at least ${minWords} words`);
  const found = sections(body);
  for (const [heading, minimum] of Object.entries(headings)) {
    const matches = found.get(heading);
    if (!matches) problems.push(`${relative}: missing heading "${heading}"`);
    else if (matches.length > 1) problems.push(`${relative}: repeated heading "${heading}"`);
    else {
      const words = wordCount(matches[0].join('\n'));
      if (words < minimum) problems.push(`${relative}: "${heading}" too thin (${words}/${minimum} words)`);
    }
  }
}

function checkData(rule, value, problems, checkFile) {
  const rows = rule.array ? value?.[rule.array] : value;
  if (rule.version !== undefined && value?.version !== rule.version) {
    problems.push(`${rule.path}: expected version ${rule.version}`);
  }
  for (const [field, type] of Object.entries(rule.optionalRootFields ?? {})) {
    if (Object.hasOwn(value ?? {}, field) && !types[type](value[field])) {
      problems.push(`${rule.path}: ${field} must be ${type}`);
    }
  }
  if (!Array.isArray(rows)) {
    problems.push(`${rule.path}: expected an array${rule.array ? ` at "${rule.array}"` : ''}`);
    return [];
  }
  if (rows.length < rule.minRows) problems.push(`${rule.path}: needs at least ${rule.minRows} rows (found ${rows.length})`);
  const valid = [];
  rows.forEach((row, index) => {
    const where = `${rule.path} row ${index + 1}`;
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      problems.push(`${where}: expected an object`);
      return;
    }
    const errors = [];
    for (const [field, type] of Object.entries(rule.fields)) {
      const matches = Array.isArray(type) ? type.includes(row[field]) : types[type](row[field]);
      if (!matches) errors.push(`${field} must be ${Array.isArray(type) ? type.join(' or ') : type}`);
      else if (type === 'file') checkFile(row[field], `${where} ${field}`);
    }
    for (const [field, type] of Object.entries(rule.optionalFields ?? {})) {
      if (Object.hasOwn(row, field) && !types[type](row[field])) errors.push(`${field} must be ${type}`);
    }
    for (const [field, max] of Object.entries(rule.maxLists ?? {})) {
      if (row[field]?.length > max) errors.push(`${field} must have at most ${max} entries`);
    }
    for (const fields of rule.ordered ?? []) {
      if (!fields.every((field, i) => i === 0 || row[fields[i - 1]] <= row[field])) {
        errors.push(`expected ${fields.join(' <= ')}`);
      }
    }
    if (rule.uniqueSolutions) {
      if (row.solutionMode === 'unique' && row.solutions !== 1) errors.push('unique puzzle must have exactly one solution');
      if (row.solutionMode === 'multiple' && row.solutions < 2) errors.push('multiple-solution puzzle must have at least two solutions');
    }
    if (errors.length) problems.push(`${where}: ${errors.join(', ')}`);
    else valid.push(row);
  });
  for (const field of [rule.uniqueBy, ...(rule.distinct ?? [])].filter(Boolean)) {
    const seen = new Set();
    for (const row of valid) {
      if (seen.has(row[field])) problems.push(`${rule.path}: duplicate ${field} "${row[field]}"`);
      seen.add(row[field]);
    }
  }
  for (const [field, values] of Object.entries(rule.covers ?? {})) {
    for (const value of values) {
      if (!valid.some((row) => row[field] === value)) problems.push(`${rule.path}: needs ${field} "${value}"`);
    }
  }
  for (const [field, counts] of Object.entries(rule.exactCounts ?? {})) {
    for (const [value, count] of Object.entries(counts)) {
      if (valid.filter((row) => row[field] === value).length !== count) {
        problems.push(`${rule.path}: needs exactly ${count} row(s) with ${field} "${value}"`);
      }
    }
  }
  return valid;
}

function reachable(start, edges) {
  const seen = new Set(start);
  const pending = [...seen];
  while (pending.length) {
    for (const neighbor of edges.get(pending.pop()) ?? []) {
      if (seen.has(neighbor)) continue;
      seen.add(neighbor);
      pending.push(neighbor);
    }
  }
  return seen;
}

function checkBranchGraph(table, rows, problems) {
  if (!rows.length) return;
  const edges = new Map(rows.map(({ id, next }) => [id, next]));
  const reverse = new Map(rows.map(({ id }) => [id, []]));
  const endings = rows.filter(({ kind }) => kind === 'ending');
  if (endings.length < 2) problems.push(`${table}: expected at least two endings`);
  for (const row of rows) {
    if (row.kind === 'ending' && row.next.length) problems.push(`${table}: ending "${row.id}" must be terminal`);
    for (const next of row.next) reverse.get(next)?.push(row.id);
  }
  if (rows[0].kind !== 'scene') problems.push(`${table}: first row must be the entry scene`);
  const fromEntry = reachable([rows[0].id], edges);
  const fromEnd = reachable(endings.map(({ id }) => id), reverse);
  for (const { id } of rows) {
    if (!fromEntry.has(id)) problems.push(`${table}: "${id}" is unreachable from the entry scene`);
    if (!fromEnd.has(id)) problems.push(`${table}: "${id}" cannot reach an ending`);
  }
}

function checkRelations(rules, tables, problems) {
  const beats = new Set(tables.get('design/levels.json')?.map(({ id }) => id));
  for (const rule of rules) {
    const rows = tables.get(rule.path);
    for (const { field, path: targetPath, target } of rule.references ?? []) {
      if (!tables.has(targetPath)) continue;
      const targetValues = new Set(tables.get(targetPath).map((row) => row[target]));
      for (const row of rows) {
        for (const value of [row[field]].flat()) {
          if (!targetValues.has(value)) problems.push(`${rule.path}: ${field} "${value}" is absent from ${targetPath}`);
        }
      }
    }
    if (rule.coverBeats && tables.has('design/levels.json')) {
      const found = new Set(rows.map((row) => row[rule.coverBeats]));
      for (const beat of beats) if (!found.has(beat)) problems.push(`${rule.path}: missing beat "${beat}"`);
      for (const beat of found) if (!beats.has(beat)) problems.push(`${rule.path}: unknown beat "${beat}"`);
    }
    if (rule.branchGraph) checkBranchGraph(rule.path, rows, problems);
    if (rule.bracketParameter) {
      const parameters = new Map(tables.get('design/parameters.json').map((row) => [row.id, row]));
      for (const { parameter, low, high, lowOutcome, highOutcome } of rows) {
        const range = parameters.get(parameter);
        if (range && !(range.min <= low && low < high && high <= range.max && lowOutcome !== highOutcome)) {
          problems.push(`${rule.path}: "${parameter}" needs a bracket inside its range with different outcomes`);
        }
      }
    }
    if (rule.acyclic) {
      const edges = new Map(rows.map((row) => [row.id, row[rule.acyclic]]));
      for (const [id, prerequisites] of edges) {
        if (reachable(prerequisites, edges).has(id)) {
          problems.push(`${rule.path}: prerequisite cycle involving "${id}"`);
          break;
        }
      }
    }
  }
}

function checkMilestones(rows, milestones, checkDocument, problems) {
  const order = rows.map(({ kind }) => kind).join(' ');
  if (!/^graybox vertical-slice(?: content)+ content-complete polish$/.test(order)) {
    problems.push('production/milestones.json: expected graybox, vertical-slice, one or more content milestones, content-complete, polish in order');
  }
  for (const { id, kind, gates } of rows) {
    checkDocument(milestones.path.replace('{milestone}', id), milestones.headings);
    for (const gate of milestones.gates[kind]) {
      if (!gates.includes(gate)) problems.push(`production/milestones.json: "${id}" is missing exit gate "${gate}"`);
    }
  }
}

function checkRpgExit(pkg, milestone, tables, read, checkFile, problems) {
  const relative = `production/evidence/${milestone}/exit.json`;
  const body = read(relative);
  if (body === undefined) return;
  try {
    const record = JSON.parse(body);
    const { firstPlayer, newContent, regression } = record;
    if (record.buildDigest !== playableIdentity(pkg.root, pkg.manifest).digest) problems.push(`${relative}: stale or missing build digest`);
    const text = (value) => typeof value === 'string' && !!value.trim();
    if (firstPlayer?.uncoached !== true || !Number.isFinite(firstPlayer.seconds) || firstPlayer.seconds <= 0 ||
      ![firstPlayer.route, firstPlayer.start, firstPlayer.end].every(text)) {
      problems.push(`${relative}: timed uncoached first-player route needs elapsed seconds and start/end conditions`);
    }
    const content = newContent?.data;
    const key = content === 'game/data/quests.json' ? 'beat' : content === 'game/data/encounters.json' ? 'id' : null;
    if (!key || !text(newContent.id) || !text(newContent.outcome) || !tables.get(content)?.some((row) => row[key] === newContent.id)) {
      problems.push(`${relative}: new-content replay needs a known quest or encounter ID and outcome`);
    }
    if (!Number.isSafeInteger(regression?.seed) || !text(regression.outcome) || regression.outcome !== regression.priorOutcome) {
      problems.push(`${relative}: regression replay needs an existing seed and matching prior/current outcomes`);
    }
    for (const [name, row] of Object.entries({ firstPlayer, newContent, regression })) {
      if (text(row?.evidence)) checkFile(row.evidence, `${relative} ${name}.evidence`);
      else problems.push(`${relative}: missing ${name}.evidence file`);
    }
  } catch (error) {
    problems.push(`${relative}: ${error.message}`);
  }
}

/** An explicit workflow or the workflow's milestone table opts the package in. */
export function productionContract(manifest, root) {
  return Object.hasOwn(manifest, 'workflow') ||
    Boolean(root && lstatSync(path.join(root, 'production', 'milestones.json'), { throwIfNoEntry: false }));
}

/** Check the package's production artifacts without running game code. */
export function production({ pkg, milestone }) {
  const workflow = pkg.manifest.workflow;
  const problems = [];
  const result = () => ({
    status: problems.length ? 'FAIL' : 'PASS',
    summary: problems.length ? problems.slice(0, 3).join('; ') : `Production artifacts complete for ${workflow}`,
    details: { workflow: typeof workflow === 'string' ? workflow : null, problems },
  });
  if (!workflow) {
    problems.push('ga.json: missing workflow');
    return result();
  }
  if (!id(workflow) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(workflow)) {
    problems.push('ga.json: workflow must be a lower-case workflow id');
    return result();
  }

  let spec;
  let base;
  try {
    spec = JSON.parse(readFileSync(new URL(`${workflow}.json`, workflows), 'utf8'));
    base = JSON.parse(readFileSync(new URL('_base.json', workflows), 'utf8'));
    if (spec?.version !== 1 || spec.base !== '_base.json' || base?.version !== 1) {
      throw new Error('invalid workflow definition');
    }
  } catch (error) {
    problems.push(`ga.json: workflow "${workflow}": ${error.code === 'ENOENT' ? 'unknown workflow' : error.message}`);
    return result();
  }

  const root = realpathSync(pkg.root);
  function checkFile(relative, where = relative) {
    try {
      const evidence = pkg.evidenceRoot && pkg.evidenceRoot !== pkg.root && !isPackageBodyPath(relative, pkg.manifest);
      return packageFile(evidence ? pkg.evidenceRoot : root, relative);
    } catch (error) {
      problems.push(`${where}: ${error.code === 'ENOENT' ? 'missing file' : error.message}`);
    }
  }
  function read(relative) {
    const file = checkFile(relative);
    if (!file) return;
    try {
      return readFileSync(file, 'utf8');
    } catch (error) {
      problems.push(`${relative}: cannot read file (${error.code ?? error.message})`);
    }
  }
  function document(relative, headings, minimum) {
    const body = read(relative);
    if (body !== undefined) checkDocument(relative, body, headings, problems, minimum);
  }

  for (const [relative, headings] of Object.entries({ ...base.documents, ...spec.documents })) {
    document(relative, headings);
  }
  for (const file of [...base.files, ...spec.files]) {
    if (typeof file === 'string') checkFile(file);
    else if (file.kind === 'source') {
      const source = read(file.path);
      if (source !== undefined && (placeholder.test(source) || !source.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '').trim())) {
        problems.push(`${file.path}: needs solver source without placeholders`);
      }
    } else document(file.path, {}, file.minWords);
  }

  const rules = [...base.data, ...spec.data];
  const tables = new Map();
  for (const rule of rules) {
    const body = read(rule.path);
    let value;
    if (body !== undefined) {
      try {
        value = JSON.parse(body);
      } catch (error) {
        problems.push(`${rule.path}: invalid JSON (${error.message})`);
      }
    }
    tables.set(rule.path, value === undefined ? [] : checkData(rule, value, problems, checkFile));
  }
  checkRelations(rules, tables, problems);
  for (const { id } of tables.get('design/levels.json')) {
    document(base.levelDocument.path.replace('{beat}', id), base.levelDocument.headings);
  }
  const milestones = tables.get('production/milestones.json');
  checkMilestones(milestones, base.milestoneDocument, document, problems);
  if (milestone !== undefined) {
    const selected = milestones.find(({ id }) => id === milestone);
    if (!selected) problems.push(`production/milestones.json: unknown milestone "${milestone}"`);
    else if (workflow === 'rpg' && selected.kind === 'vertical-slice') checkRpgExit(pkg, milestone, tables, read, checkFile, problems);
  }
  return result();
}
