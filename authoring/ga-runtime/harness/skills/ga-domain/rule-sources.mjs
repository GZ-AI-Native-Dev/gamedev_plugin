import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { packageBytes } from '../../cli/lib/blind.mjs';

const text = (value) => typeof value === 'string' && !!value.trim();
const slug = (value) => text(value) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
const filePath = (value) => text(value) && value.split('/').every((part) =>
  part && part !== '.' && part !== '..' && !/[\\:\0]/u.test(part));
const webUrl = (value) => {
  try {
    const url = new URL(value);
    return text(value) && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
};
const isoDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
};

export function ruleSourceProblems(contract, { knowledge, publicRelease = false, playable = 'game' } = {}) {
  const problems = [];
  const rows = contract?.ruleSources;
  const sources = new Set();
  if (rows !== undefined && !Array.isArray(rows)) return ['ruleSources must be an array'];
  if (contract?.learningClaim !== undefined && !text(contract.learningClaim)) {
    problems.push('learningClaim must name the improvement the game claims');
  }
  for (const [index, source] of (rows ?? []).entries()) {
    const label = `ruleSources[${index}]`;
    const { id, publisher, url, file, version, date, summary, scope } = source ?? {};
    if (!slug(id) || sources.has(id)) problems.push(`${label} needs a unique slug ID`);
    else sources.add(id);
    if (![publisher, summary].every(text) || (!text(version) && !isoDate(date)) ||
        (version !== undefined && !text(version)) || (date !== undefined && !isoDate(date))) {
      problems.push(`${label} needs a publisher, summary and version or valid date`);
    }
    if ((url === undefined) === (file === undefined) ||
        (url !== undefined && !webUrl(url)) || (file !== undefined && !filePath(file))) {
      problems.push(`${label} needs one HTTP(S) URL or package-relative file`);
    }
    if (!['public', 'private'].includes(scope)) problems.push(`${label} needs a public or private scope`);
    if (scope === 'private' && (publicRelease || (filePath(file) && file.split('/')[0] === playable))) {
      problems.push(`${label} is private and cannot be distributed`);
    }
  }
  if (knowledge !== undefined && !Array.isArray(knowledge?.rules)) return [...problems, 'knowledge.rules must be an array'];
  for (const [index, rule] of (knowledge?.rules ?? []).entries()) {
    const { source, sourceId, section } = rule ?? {};
    if (sourceId === undefined && section === undefined && text(source) && rows === undefined) continue;
    if (!sources.has(sourceId) || !text(section)) {
      problems.push(`rules[${index}] needs a registered sourceId and section`);
    }
  }
  return problems;
}

export async function checkRuleSources(root, contract, options) {
  const problems = ruleSourceProblems(contract, options);
  if (problems.length) return problems;
  for (const [index, { file }] of (contract?.ruleSources ?? []).entries()) {
    if (file === undefined) continue;
    const bytes = await packageBytes(root, file).catch(() => null);
    if (!bytes?.length) problems.push(`ruleSources[${index}] needs a readable, nonempty package file`);
  }
  return problems;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [directory, flag] = process.argv.slice(2);
  if (!directory || (flag !== undefined && flag !== '--public')) {
    console.error('Usage: node harness/skills/ga-domain/rule-sources.mjs <package> [--public]');
    process.exitCode = 2;
  } else {
    try {
      const root = path.resolve(directory);
      const json = async (name) => JSON.parse(await packageBytes(root, name));
      const manifest = await json('ga.json');
      const problems = await checkRuleSources(root, await json('requirements.json'), {
        knowledge: await json('design/knowledge.json'), playable: manifest.entry.split('/')[0],
        publicRelease: flag === '--public',
      });
      for (const problem of problems) console.error(problem);
      process.exitCode = problems.length ? 1 : 0;
      if (!problems.length) console.log('Rule source declarations pass');
    } catch (error) {
      console.error(error.message);
      process.exitCode = 2;
    }
  }
}
