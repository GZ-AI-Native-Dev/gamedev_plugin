import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readCommand } from './command-meta.mjs';
import { connectStdio } from '../../agent-api/js/ga-env.mjs';
import { pairedInterval, runArena, winInterval } from './arena.mjs';
import { packageJSON } from './blind.mjs';
import { runWindow } from './window.mjs';
import { materializeTemplatePreview, templateFromSourceDirectory } from '../../kits/genre-templates/build.mjs';

const DEMO = 'room-management';
const OUTPUT = '.ga-tmp/run-card';
const SPLIT = 'showcase';
const CONFIDENCE = 0.95;
const EXCLUSIONS = ['held-out evaluation', 'human improvement', 'agent training or self-play over time', 'other difficulty levels or scenarios'];
const requireThat = (condition, message) => { if (!condition) throw new Error(message); };
const relative = (file) => path.relative(process.cwd(), path.resolve(file)) || '.';
const shellWord = (word) => /^[a-zA-Z0-9_./,:=-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`;
const shellCommand = (args) => args.map((arg) => shellWord(String(arg))).join(' ');

function successOnSeeds(entry, tasks) {
  requireThat(entry?.n === tasks.length && entry.episodes?.length === tasks.length,
    'Solo run cards need one completed arena episode per policy and seed');
  return entry.episodes.map(({ task, outcomes, truncated }, index) => {
    const results = Object.values(outcomes);
    requireThat(!truncated && results.length === 1 && typeof results[0]?.success === 'boolean'
      && ['seed', 'split', 'difficulty', 'scenario'].every((key) => task[key] === tasks[index][key]),
    'Arena episode does not match its public task or has no terminal result');
    return Number(results[0].success);
  });
}

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

function benchmarkSummary(entries, independent) {
  const wins = entries.filter(({ outcome }) => outcome.success).length;
  return {
    n: entries.length, successes: wins, successRate: wins / entries.length,
    wilson95: independent ? winInterval(wins, entries.length) : null,
    meanReturn: mean(entries.map(({ total }) => total)),
  };
}

function seatEpisode(episode, seat) {
  const id = Object.keys(episode.outcomes)[seat];
  return { outcome: episode.outcomes[id], total: episode.returns[id] };
}

const difficultyBand = (rate) => rate < 0.2 ? 'below-window' : rate > 0.8 ? 'above-window' : 'in-window';

export function buildRunCard({ description, arena, packagePath, title, capabilityId, policies,
  split = SPLIT, privateCard = false, measuredWindow, evidence = {}, copy }) {
  const { game, seats, tasks, n, table } = arena;
  // `describe` calls its environment API version `version`; arena owns the package version.
  requireThat(description.id === game.id && description.digest === game.digest,
    'Environment description and arena results are from different builds');
  const capability = description.capabilities?.find(({ id }) => id === capabilityId);
  requireThat(capability, 'Unknown capability: ' + capabilityId);
  const range = description.tasks?.splits?.[split];
  const { difficulty, scenario } = tasks[0] ?? {};
  const seeds = tasks.map(({ seed }) => seed);
  requireThat(range && n > 0 && n === tasks.length && new Set(seeds).size === n
    && description.tasks.difficulties.includes(difficulty) && tasks.every((task) => task.split === split
      && Number.isSafeInteger(task.seed) && task.seed >= range.from && task.seed <= range.to
      && task.difficulty === difficulty && task.scenario === scenario),
  'Run cards require distinct seeds from one split, difficulty and scenario');
  requireThat(privateCard || split === SPLIT, 'Public run cards use showcase seeds');
  requireThat(Number.isSafeInteger(seats) && seats > 0, 'Choose tasks from a scenario with a fixed seat count');

  const { baseline, candidate } = policies;
  requireThat(baseline.id !== candidate.id, 'Choose two different policies');
  let result, summaries, episodeCount;
  if (seats === 1) {
    const before = table.find(({ policy }) => policy === baseline.id);
    const after = table.find(({ policy }) => policy === candidate.id);
    const beforeSuccess = successOnSeeds(before, tasks);
    const afterSuccess = successOnSeeds(after, tasks);
    summaries = {
      baseline: benchmarkSummary(before.episodes.map((episode) => seatEpisode(episode, 0)), true),
      candidate: benchmarkSummary(after.episodes.map((episode) => seatEpisode(episode, 0)), true),
    };
    episodeCount = n * 2;
    const comparison = pairedInterval(afterSuccess.map((value, index) => value - beforeSuccess[index]));
    requireThat(beforeSuccess.reduce((sum, value) => sum + value, 0) === before.wins
      && afterSuccess.reduce((sum, value) => sum + value, 0) === after.wins,
    'Arena totals do not match the terminal results');
    result = {
      metric: 'verified-success-rate',
      baseline: { successes: before.wins, rate: before.rate, interval: before.interval, confidence: CONFIDENCE, method: 'wilson' },
      candidate: { successes: after.wins, rate: after.rate, interval: after.interval, confidence: CONFIDENCE, method: 'wilson' },
      comparison: { ...comparison, method: 'paired-hoeffding' },
    };
  } else if (seats === 2) {
    const match = table.find(({ a, b }) => (a === candidate.id && b === baseline.id)
      || (a === baseline.id && b === candidate.id));
    requireThat(match?.n === n, 'Arena output is missing the seat-swapped comparison');
    const { a, delta, interval, confidence } = match;
    const baselineSeat = Number(a !== baseline.id);
    const entries = (seat) => match.episodes.flatMap(({ forward, reverse }) =>
      [seatEpisode(forward, seat), seatEpisode(reverse, 1 - seat)]);
    summaries = {
      baseline: benchmarkSummary(entries(baselineSeat), false),
      candidate: benchmarkSummary(entries(1 - baselineSeat), false),
    };
    episodeCount = n * 2;
    result = {
      metric: 'seat-score-difference',
      comparison: { n, delta: a === candidate.id || delta === 0 ? delta : -delta,
        interval: a === candidate.id ? interval : [-interval[1], -interval[0]], confidence, method: 'paired-hoeffding' },
    };
  } else {
    const [league] = table;
    requireThat(table.length === 1 && league?.n === n && league.standings.length === 2,
      'Arena output is missing the two-policy league comparison');
    const episodes = league.episodes.flatMap(({ rotations }) => rotations);
    const entries = (id) => episodes.flatMap(({ assignments, episode }) => Object.keys(episode.outcomes)
      .flatMap((seat, index) => assignments[seat] === id ? [seatEpisode(episode, index)] : []));
    summaries = {
      baseline: benchmarkSummary(entries(baseline.id), false),
      candidate: benchmarkSummary(entries(candidate.id), false),
    };
    episodeCount = episodes.length;
    result = {
      metric: 'rotated-seat-score',
      standings: league.standings,
      interval: { method: 'seed-level-hoeffding', confidence: league.confidence },
    };
  }

  return {
    format: 'ga.run-card.v1',
    game: { ...game, title },
    capability: { id: capability.id, description: capability.description, evaluationSplit: capability.eval?.split },
    policies,
    ...(copy && { copy }),
    sample: { split, scenario: scenario ?? null, difficulty, seeds, n, episodes: episodeCount, seats },
    result,
    benchmark: {
      format: 'ga.rl-benchmark.v1',
      visibility: privateCard ? 'private' : 'showcase',
      availableSplits: Object.keys(description.tasks.splits),
      metrics: summaries,
      difficultyWindow: measuredWindow ? {
        policy: measuredWindow.policy, split: measuredWindow.split, selected: measuredWindow.selected,
        ...(measuredWindow.opponent ? { opponent: measuredWindow.opponent } : {}),
        scenario: scenario ?? null,
        curve: measuredWindow.curve.map((entry) => ({ ...entry, band: difficultyBand(entry.rate) })),
      } : { status: 'not-measured', successBand: [0.2, 0.8] },
      knowledgeAblation: evidence.knowledgeAblation ?? { status: 'not-measured' },
      humanLadder: evidence.humanLadder ?? { status: 'not-measured', ratingAnchors: arena.ratingAnchors ?? [] },
    },
    reproduce: {
      command: shellCommand(['npx', 'ga', 'arena', packagePath, '--split', split, '--difficulty', difficulty,
        ...(scenario === undefined ? [] : ['--scenario', scenario]), '--seeds', seeds.join(','), '--policies', `${baseline.id},${candidate.id}`]),
      node: process.version,
    },
    notCovered: EXCLUSIONS.filter((item) => split !== 'heldout' || item !== 'held-out evaluation'),
  };
}

const COPY = {
  en: {
    page: 'Agent run card', split: 'Public showcase', sample: (n, episodes, seats) => `${n} seeds · ${episodes} completed runs · ${seats} ${seats === 1 ? 'seat' : 'seats'}`,
    comparison: 'Policy comparison', policy: 'Policy', baseline: 'Baseline', candidate: 'Candidate',
    success: 'Runs passed', rate: 'Success rate', interval: '95% interval',
    difference: 'Candidate advantage', points: 'percentage points', paired: '95% interval using matched seeds',
    seatScore: 'Each seed runs twice with seats swapped. A win scores 1, a draw ½, and a loss 0.',
    league: 'Mean seat score across rotations',
    limits: 'What this run covers', scope: 'This fixed public run leaves held-out performance, human improvement, agent training over time, and other scenarios and difficulty levels unmeasured.',
    reproduce: 'Run it again', root: 'From the workspace with Game-Anything installed:',
    input: 'Seeds and build', difficulty: 'Difficulty', scenario: 'Scenario', defaultScenario: 'default',
    seeds: 'Seeds in run order', digest: 'Rules digest', build: 'Game version', capability: 'Capability', json: 'Run card JSON',
  },
  'zh-CN': {
    page: '智能体运行卡', split: '公开展示集', sample: (n, episodes, seats) => `${n} 个种子 · ${episodes} 局已结算 · ${seats} 个席位`,
    comparison: '策略对比', policy: '策略', baseline: '基准策略', candidate: '候选策略',
    success: '达标局数', rate: '达标率', interval: '95% 区间',
    difference: '候选策略优势', points: '个百分点', paired: '按相同种子配对计算的 95% 区间',
    seatScore: '同一个种子交换席位各跑一局。胜得 1 分，平得半分，负得 0 分。',
    league: '轮换席位后的平均得分',
    limits: '这次测到了什么', scope: '结果来自这组固定的公开种子。正式留出集、真人进步、智能体长期训练效果以及其他场景和难度需另行测试。',
    reproduce: '再跑一次', root: '在已安装 Game-Anything 的工作区运行以下命令。',
    input: '种子与版本', difficulty: '难度', scenario: '场景', defaultScenario: '默认',
    seeds: '种子（按运行顺序）', digest: '规则摘要值', build: '游戏版本', capability: '能力', json: '运行卡 JSON',
  },
};

const escape = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const percent = (rate) => `${(rate * 100).toFixed(1).replace(/\.0$/, '')}%`;
const points = (rate) => `${rate > 0 ? '+' : ''}${(rate * 100).toFixed(1).replace(/\.0$/, '')}`;

export function renderRunCard(card) {
  const { game, capability, policies, sample, result, reproduce } = card;
  const sections = Object.entries(COPY).map(([lang, copy]) => {
    const { comparison, standings } = result;
    const localized = card.copy?.[lang] ?? {};
    const title = localized.title ?? game.title;
    const description = localized.description ?? capability.description;
    const rows = (result.baseline || standings) && ['baseline', 'candidate'].map((role) => {
      const { id } = policies[role];
      const metric = result[role] ?? standings.find(({ policy }) => policy === id);
      const detail = localized.policies?.[id];
      return `<tr><th scope="row">${copy[role]}<br><code>${escape(id)}</code>${detail ? `<small>${escape(detail)}</small>` : ''}</th>
        <td><strong>${percent(metric.rate)}</strong>${metric.successes === undefined ? '' : `<small>${metric.successes} / ${sample.n}</small>`}</td>
        <td>${metric.interval.map(percent).join(' – ')}</td></tr>`;
    }).join('');
    return `<main id="${lang}" lang="${lang}">
      <header><p class="meta">${copy.page} / ${copy.split}</p><h1>${escape(title)}</h1>
      <p class="lead"${localized.description ? '' : ' lang="en"'}>${escape(description)}</p><p>${copy.sample(sample.n, sample.episodes, sample.seats)}</p></header>
      <section aria-labelledby="comparison-${lang}"><h2 id="comparison-${lang}">${copy.comparison}</h2>
      ${rows ? `<table><thead><tr><th scope="col">${copy.policy}</th><th scope="col">${standings ? copy.league : `${copy.rate}<small>${escape(localized.success ?? copy.success)}</small>`}</th>
      <th scope="col">${copy.interval}</th></tr></thead><tbody>${rows}</tbody></table>`
    : `<p>${copy.baseline} <code>${escape(policies.baseline.id)}</code> / ${copy.candidate} <code>${escape(policies.candidate.id)}</code></p><p>${copy.seatScore}</p>`}
      ${comparison ? `<p class="difference">${copy.difference} <strong>${points(comparison.delta)} ${copy.points}</strong><br>
      <small>${copy.paired} (${comparison.interval.map(points).join(lang === 'en' ? ' to ' : ' 至 ')} ${copy.points})</small></p>` : ''}</section>
      <section aria-labelledby="limits-${lang}"><h2 id="limits-${lang}">${copy.limits}</h2><p>${copy.scope}</p></section>
      <section aria-labelledby="reproduce-${lang}"><h2 id="reproduce-${lang}">${copy.reproduce}</h2>
      <p>${copy.root}</p><pre><code>${escape(reproduce.command)}</code></pre>
      <details><summary>${copy.input}</summary><dl>
      <dt>${copy.capability}</dt><dd><code>${escape(capability.id)}</code></dd><dt>${copy.build}</dt><dd>${escape(game.version)}</dd>
      <dt>${copy.difficulty}</dt><dd>${sample.difficulty}</dd><dt>${copy.scenario}</dt><dd>${escape(sample.scenario ?? copy.defaultScenario)}</dd>
      <dt>${copy.seeds}</dt><dd>${sample.seeds.join(', ')}</dd><dt>${copy.digest}</dt><dd><code>${escape(game.digest)}</code></dd>
      </dl></details><p><a href="run-card.json">${copy.json}</a></p></section>
    </main>`;
  }).join('\n');

  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(game.title)} | Agent run card</title>
<style>
  :root{color-scheme:light;--paper:#f7f2e7;--ink:#252824;--green:#284d43;--muted:#514c43;--rule:#c5bba7;--pale:#e9eee3}
  *{box-sizing:border-box} [hidden]{display:none!important}
  body{margin:0 auto;padding:1.25rem clamp(1rem,5vw,3rem) 2rem;max-width:58rem;background:var(--paper);color:var(--ink);font:1rem/1.55 "Avenir Next",system-ui,sans-serif}
  nav{display:flex;justify-content:flex-end;gap:1rem;margin-bottom:2rem} a{color:var(--green);text-underline-offset:.2em}
  a[aria-current]{font-weight:700} :focus-visible{outline:2px solid var(--green);outline-offset:3px}
  main:not([hidden])+main:not([hidden]){margin-top:4rem} header{border-bottom:2px solid var(--green);padding-bottom:.5rem} .meta,small{color:var(--muted)}
  h1{margin:.15rem 0 .5rem;font-size:clamp(2.2rem,7vw,4rem);letter-spacing:-.04em;line-height:1.08} h2{font-size:1.15rem;margin:0 0 .5rem}
  p{margin:.5rem 0 1rem} .lead{font-size:1.12rem} section{margin-top:1.6rem}
  table{border-collapse:collapse;width:100%;text-align:left;font-variant-numeric:tabular-nums}
  th,td{border-bottom:1px solid var(--rule);padding:.55rem .5rem;vertical-align:top;overflow-wrap:anywhere} th:first-child{width:48%;padding-left:0}
  td strong{font-size:1.55rem;line-height:1.15} small{display:block;font-size:.85rem;font-weight:400}
  .difference{margin-top:.7rem;padding:.6rem .8rem;background:var(--pale);border-left:3px solid var(--green)} .difference strong{color:var(--green)}
  pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#eee7d8;padding:.7rem .8rem;font-size:.85rem} code{overflow-wrap:anywhere}
  summary{cursor:pointer} dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:.3rem 1rem} dd{margin:0;overflow-wrap:anywhere}
  @media(max-width:30rem){nav{margin-bottom:1rem} th,td{padding:.45rem .25rem} td strong{font-size:1.25rem}}
</style>
<nav aria-label="Language / 语言"><a href="?lang=en" lang="en">English</a><a href="?lang=zh-CN" lang="zh-CN">简体中文</a></nav>
${sections}
<script>
  const lang = new URLSearchParams(location.search).get('lang') === 'zh-CN' ? 'zh-CN' : 'en';
  document.documentElement.lang = lang;
  for (const main of document.querySelectorAll('main')) main.hidden = main.lang !== lang;
  document.querySelector('nav a[lang="' + lang + '"]').setAttribute('aria-current', 'page');
  document.title = document.querySelector('main:not([hidden]) h1').textContent + ' | ' + (lang === 'en' ? 'Agent run card' : '智能体运行卡');
</script>
</html>\n`;
}

async function policyEntry(dir, manifest, id) {
  requireThat(!id.startsWith('llm:') && !id.startsWith('llm+provider:'), 'Use a built-in or a local JS or .py policy');
  const file = ['random', 'idle', 'informed'].includes(id)
    ? (id === 'informed' && manifest.baselines?.informed ? path.resolve(dir, manifest.baselines.informed) : new URL('./arena.mjs', import.meta.url))
    : id;
  requireThat(file instanceof URL || /\.(?:cjs|mjs|js|py)$/.test(file), 'Use a built-in or a local JS or .py policy');
  const bytes = await readFile(file);
  return { id, entrySha256: createHash('sha256').update(bytes).digest('hex') };
}

export async function runCard(dir, options = {}) {
  const out = options.out ?? OUTPUT;
  const privateCard = Boolean(options.private);
  const split = options.split ?? SPLIT;
  requireThat(privateCard || (split === SPLIT && !options.evidence),
    'Use --private for non-showcase splits or private evidence');
  requireThat(options['window-n'] === undefined || options['window-policy'], '--window-n requires --window-policy');
  requireThat(!existsSync(out), 'Run card output already exists: ' + out);
  const ids = (options.policies ?? 'random,informed').split(',');
  requireThat(ids.length === 2 && ids.every(Boolean) && ids[0] !== ids[1], 'Use --policies baseline,candidate');
  const seeds = options.seeds?.split(',').map(Number);
  requireThat(seeds === undefined || options.n === undefined, 'Use either --seeds or --n');

  const template = dir === undefined ? DEMO : templateFromSourceDirectory(dir);
  if (template) dir = materializeTemplatePreview(template);
  const packagePath = relative(dir);
  const client = connectStdio(packagePath);
  let description;
  try { description = await client.describe(); }
  finally { await client.close(); }
  requireThat(description.tasks?.splits?.[split], `The game does not declare env.tasks.splits.${split}. Add a disjoint showcase range, or run ${shellCommand(['npx', 'ga', 'runcard', packagePath, '--private', '--split', 'heldout'])}.`);
  const capabilityId = options.capability ?? description.capabilities?.[0]?.id;
  requireThat(description.capabilities?.some(({ id }) => id === capabilityId), 'Unknown capability: ' + capabilityId);
  const manifest = JSON.parse(await readFile(path.join(dir, 'ga.json'), 'utf8'));
  const [baseline, candidate] = await Promise.all(ids.map((id) => policyEntry(dir, manifest, id)));
  const scenario = options.scenario ?? description.tasks.scenarios?.[0];
  const arena = await runArena(packagePath, {
    policies: ids, split, seeds, n: Number(options.n ?? 32),
    difficulty: options.difficulty === undefined ? undefined : Number(options.difficulty),
    scenario,
  }).catch((error) => {
    if (!error.message.includes('Declare baselines.informed')) throw error;
    throw new Error(`${error.message}. Set baselines.informed to a package-relative policy module, or run ${shellCommand(['npx', 'ga', 'runcard', packagePath, '--policies', 'random,./your-policy.mjs'])} after creating the policy file.`);
  });
  const measuredWindow = options['window-policy'] && await runWindow(packagePath, {
    policy: options['window-policy'], n: Number(options['window-n'] ?? 32), scenario, serveCount: 0,
  });
  const evidence = options.evidence
    ? await readBenchmarkEvidence(options.evidence, arena, { baseline, candidate }) : undefined;
  const copy = Object.fromEntries(await Promise.all(Object.keys(COPY).map(async (lang) => {
    const strings = await packageJSON(path.resolve(dir), `${manifest.i18n?.dir ?? 'game/i18n'}/${lang}.json`)
      .catch(() => null);
    const title = [strings?.title, strings?.ui?.title].find((value) => typeof value === 'string' && value.trim());
    return [lang, { title, ...manifest.runCard?.copy?.[lang] }];
  })));
  const card = buildRunCard({ description, arena, packagePath, title: manifest.title ?? arena.game.id,
    capabilityId, policies: { baseline, candidate }, split, privateCard, measuredWindow, evidence, copy });
  await mkdir(path.dirname(out), { recursive: true });
  await mkdir(out);
  await writeFile(path.join(out, 'run-card.json'), JSON.stringify(card, null, 2) + '\n', { flag: 'wx' });
  if (!privateCard) await writeFile(path.join(out, 'index.html'), renderRunCard(card), { flag: 'wx' });
  console.log([path.join(out, 'run-card.json'), ...(!privateCard ? [path.join(out, 'index.html')] : [])].join('\n'));
  return 0;
}

async function readBenchmarkEvidence(file, arena, { baseline, candidate }) {
  const source = JSON.parse(await readFile(file, 'utf8'));
  const match = (entry) => arena.tasks.every((task, index) =>
    ['seed', 'split', 'difficulty', 'scenario'].every((key) => task[key] === entry[index]?.[key]));
  const hasSource = (value) => typeof value?.evidence === 'string' && value.evidence.trim();
  requireThat(source.gameDigest === arena.game.digest && source.baseline === baseline.id
    && source.candidate === candidate.id && source.tasks?.length === arena.n && match(source.tasks),
  'Benchmark evidence must match the game digest, policies and ordered tasks');
  const { knowledgeAblation: ablation, humanLadder: human } = source;
  const output = {};
  if (ablation) {
    requireThat(hasSource(ablation) && typeof ablation.metric === 'string' && ablation.metric.trim()
      && [ablation.normalGap, ablation.randomizedGap].every(Number.isFinite), 'Invalid knowledge ablation evidence');
    output.knowledgeAblation = { ...ablation, gap: ablation.normalGap - ablation.randomizedGap, status: 'supplied' };
  }
  if (human) {
    requireThat(hasSource(human) && typeof human.metric === 'string' && human.metric.trim()
      && Number.isSafeInteger(human.participants) && human.participants > 0
      && [human.humanScore, human.agentScore].every(Number.isFinite), 'Invalid human ladder evidence');
    output.humanLadder = { ...human, status: 'supplied' };
  }
  return output;
}

export async function runCardMain(argv) {
  const { help, args } = readCommand(['runcard', ...argv]);
  if (help) { console.log(help); return 0; }
  return runCard(args._[1], args);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.exitCode = await runCardMain(process.argv.slice(2)); }
  catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
