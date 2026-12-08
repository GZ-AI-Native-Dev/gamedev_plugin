// The art polish loop measures each frame, diagnoses the largest visible issues and retests the fixes.
// fixed shot set → critique against real references → fix the worst 3–5 → reshoot → log → repeat,
// stop after ≥5 rounds with two clean rounds in a row and an independent read.
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openGame, tighten } from './runtime.mjs';
import { gamePlatforms, isCanvasOnly, platformViewport, PORTFOLIO_LOCALES, readingUnits, VIEWPORTS as DEFAULT_VIEWS } from './presentation.mjs';
import { packageBytes, packageJSON, playableIdentity } from './blind.mjs';
import { sha256 } from './encoding.mjs';
// Loaded on first use: the pull-request verifier imports this module on a host without dependencies installed.
const sharp = async (...args) => (await import('sharp')).default(...args);
import { projectStyle } from './styles.mjs';
import { verifyVisualJudge } from './judge.mjs';
import { describeTextOcclusion, textOcclusions } from './art-text.mjs';

export const VIEWPORTS = { desktop: DEFAULT_VIEWS.art, phone: DEFAULT_VIEWS.phone };
export function artViewport(manifest, platform) {
  return manifest.platforms === undefined && manifest.orientation === undefined
    ? VIEWPORTS[platform] : platformViewport(manifest, platform);
}
const ART_DEFAULTS = { minRounds: 5, cleanRounds: 2, minReferences: 10, maxFlatShare: 0.45, maxTextOverlaps: 0 };

export function shotPlan(pkg) {
  const s = pkg.manifest.shots || {};
  return {
    seeds: s.seeds || [1001, 1002],
    steps: s.steps || [0, 10, 30, 'end'],
    viewports: (s.viewports || [gamePlatforms(pkg.manifest)[0]]).filter((view) => gamePlatforms(pkg.manifest).includes(view)),
    freezeViewports: (s.freezeViewports || gamePlatforms(pkg.manifest)).filter((view) => gamePlatforms(pkg.manifest).includes(view)),
    policy: s.policy || 'informed',
    replays: s.replays || {},
    visits: s.visits || [],
  };
}

const pad = (n) => String(n).padStart(2, '0');
export const roundDir = (pkg, n) => pkg.path('qa', 'art', `r${pad(n)}`);

// In-page metrics for one frame: flat (texture-less) area share and overlapping text boxes.
export async function frameMetrics(page, { textOnly = false } = {}) {
  const metrics = await page.evaluate((textOnly) => {
    const out = { textOverlaps: [] };
    // Per-line boxes of text that is actually on top (not covered by a modal or another layer).
    const boxes = [];
    for (const el of document.querySelectorAll('body *')) {
      if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity <= 0.05 || el.closest('[aria-hidden="true"]')) continue;
      for (const r of el.getClientRects()) {
        if (r.width < 2 || r.height < 2) continue;
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (!top || !(top === el || el.contains(top) || top.contains(el))) continue;
        boxes.push({ el, r });
      }
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (w > 2 && h > 2 && w * h > 0.25 * Math.min(a.r.width * a.r.height, b.r.width * b.r.height)) {
        out.textOverlaps.push(`${a.el.textContent.trim().slice(0, 20)} × ${b.el.textContent.trim().slice(0, 20)}`);
      }
    }
    if (textOnly) return out;
    // Game world vs. app panels. A grid point is "world" when the first painted layer under it is a
    // canvas, svg, img or video (transparent hotspots and text over the world do not count against it);
    // it is "panel" when an opaque box (background colour alpha > 0.5 or a background image) comes first.
    const painted = (el) => {
      const cs = getComputedStyle(el);
      const m = cs.backgroundColor.match(/rgba?\(([^)]+)\)/);
      const a = m ? (m[1].split(/[ ,/]+/).filter(Boolean)[3] ?? 1) : 0;
      return Number(a) > 0.5 || (cs.backgroundImage && cs.backgroundImage !== 'none');
    };
    // Only big pictures are world: an icon, a sparkline in a card or an svg glyph on a button is not.
    const big = (el) => { const r = el.getBoundingClientRect(); return r.width * r.height >= 0.04 * innerWidth * innerHeight; };
    const isWorld = (el) => {
      const root = el instanceof SVGElement && !(el instanceof SVGSVGElement) ? el.ownerSVGElement || el : el;
      return (root instanceof HTMLCanvasElement || root instanceof SVGSVGElement || root.tagName === 'IMG' || root.tagName === 'VIDEO'
        || (root.hasAttribute('data-ga-world-surface') && painted(root))) && big(root);
    };
    const layerAt = (x, y) => {
      for (const el of document.elementsFromPoint(x, y)) {
        if (isWorld(el)) return 'world';
        if (el === document.body || el === document.documentElement) return 'page';
        if (painted(el)) return 'panel';
      }
      return 'page';
    };
    // Hit-test what is painted, not what takes clicks: a click-through world canvas is still the world.
    const force = document.createElement('style');
    force.textContent = '*{pointer-events:auto!important}';
    document.head.appendChild(force);
    const GX = 48, GY = 27;
    let world = 0;
    for (let i = 0; i < GX; i++) for (let j = 0; j < GY; j++) {
      if (layerAt((i + 0.5) * innerWidth / GX, (j + 0.5) * innerHeight / GY) === 'world') world++;
    }
    out.worldShare = world / (GX * GY);
    // An action is "in the world" when the world shows beneath its centre (a hotspot over the scene)
    // or it is itself drawn in svg. Buttons on panels and cards are not.
    const acts = [...document.querySelectorAll('[data-ga-action]')].filter((el) => {
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !el.disabled && r.bottom > 0 && r.top < innerHeight;
    });
    let inWorld = 0;
    for (const el of acts) {
      if (el.hasAttribute('aria-keyshortcuts')) { inWorld++; continue; } // on-screen pad mirroring keys (real-time games)
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (el instanceof SVGElement && isWorld(el)) { inWorld++; continue; }
      const under = document.elementsFromPoint(x, y);
      const k = under.indexOf(el);
      const rest = k >= 0 ? under.slice(k) : under;
      let verdict = 'panel';
      for (const u of rest) {
        if (isWorld(u)) { verdict = 'world'; break; }
        if (u === document.body || u === document.documentElement) break;
        if (painted(u) && u !== el) break;
      }
      if (verdict === 'world') inWorld++;
    }
    force.remove();
    // Record text the player can actually see. The host applies the language's reading units.
    const visibleText = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = n.textContent.trim(); const el = n.parentElement;
      if (!t || !el || el.closest('script,style,noscript,[aria-hidden="true"]')) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || +cs.opacity <= 0.05) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
      const top = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)));
      if (!top || !(top === el || el.contains(top) || top.contains(el))) continue;
      visibleText.push(t);
    }
    out.visibleText = visibleText;
    out.locale = document.documentElement.lang;
    out.actions = acts.length;
    out.actionsInWorld = inWorld;
    return out;
  }, textOnly);
  if (metrics.visibleText) {
    const { locale, visibleText } = metrics;
    if (/^(?:en|zh)(?:-|$)/i.test(locale) || !locale) {
      metrics.words = visibleText.reduce((sum, line) => sum +
        (line.match(/[\u3400-\u9fff\uf900-\ufaff]/g) ?? []).length +
        (line.match(/[A-Za-z0-9]+/g) ?? []).length, 0);
    } else {
      metrics.words = visibleText.reduce((sum, line) => sum + readingUnits(line, locale), 0);
    }
    delete metrics.visibleText;
    delete metrics.locale;
  }
  metrics.textOcclusions = await page.evaluate(textOcclusions);
  metrics.textOverlaps.push(...metrics.textOcclusions.map(describeTextOcclusion));
  return metrics;
}

// Share of 24 px tiles that are a single flat colour (no texture, no light falloff, no detail).
async function flatShare(browser, png) {
  const page = await browser.newPage();
  try {
    return await page.evaluate(async (b64) => {
      const img = new Image(); img.src = `data:image/jpeg;base64,${b64}`; await img.decode();
      const W = 400, H = Math.round(400 * img.height / img.width);
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0, W, H);
      const d = g.getImageData(0, 0, W, H).data;
      const T = 6; let flat = 0, n = 0;
      for (let ty = 0; ty + T <= H; ty += T) for (let tx = 0; tx + T <= W; tx += T) {
        let s = 0, s2 = 0;
        for (let y = ty; y < ty + T; y++) for (let x = tx; x < tx + T; x++) {
          const k = (y * W + x) * 4, l = 0.2126 * d[k] + 0.7152 * d[k + 1] + 0.0722 * d[k + 2];
          s += l; s2 += l * l;
        }
        const m = s / (T * T); if (s2 / (T * T) - m * m < 1.0) flat++; n++;
      }
      return flat / n;
    }, png.toString('base64'));
  } finally { await page.close(); }
}

// Shoot the fixed set for one round. Each seed replays the informed agent's game and stops at the
// listed steps; 'end' is the final screen.
export async function shootRound(ctx, round, { all = false } = {}) {
  const { pkg, browser, base } = ctx;
  const plan = shotPlan(pkg);
  const dir = roundDir(pkg, round);
  const shots = [];
  const replays = [];
  for (const visit of plan.visits) {
    if (!['phase', 'event'].includes(visit.kind) || typeof visit.id !== 'string' || !visit.id ||
      !plan.seeds.some((seed) => (visit.seed === undefined || visit.seed === seed) &&
        (visit.policy === undefined || visit.policy === (plan.replays[seed] || plan.policy)))) {
      throw new Error('invalid art shot visit or replay selector');
    }
  }
  mkdirSync(dir, { recursive: true });
  for (const vpName of all ? plan.freezeViewports : plan.viewports) {
    const { width, height, dpr } = artViewport(pkg.manifest, vpName);
    for (const seed of plan.seeds) {
      const game = await openGame(browser, pkg, base, { seed, fast: false, viewport: { width, height }, deviceScaleFactor: dpr });
      try {
        if (!game.agentReady) throw new Error(`${vpName} seed ${seed}: ${game.readinessError || 'browser agent unavailable'}`);
        const { page, errors } = game;
        const policy = plan.replays[seed] || plan.policy;
        const planned = await page.evaluate(([options, seed, policy]) =>
          window.__GA_AGENTS__.episode(policy, seed, { ...options, keepTrace: true }), [pkg.playtest, seed, policy]);
        if (planned.error || !planned.trace.length) throw new Error(`${vpName} seed ${seed}: ${planned.error || 'empty replay'}`);
        const visits = plan.visits.filter((visit) => (visit.seed === undefined || visit.seed === seed) &&
          (visit.policy === undefined || visit.policy === policy));
        replays.push({ viewport: vpName, seed, policy, status: planned.status, steps: planned.trace.length });
        const stops = new Set(plan.steps.map((step) => step === 'end' ? planned.trace.length : Math.min(step, planned.trace.length)));
        const seen = new Set();
        await page.evaluate((seed) => window.__GA__.reset(seed), seed);
        for (let step = 0; step <= planned.trace.length; step++) {
          const state = await page.evaluate((id) => {
            const api = window.__GA__;
            if (id !== null) {
              const action = api.legalActions().find((entry) => entry.id === id);
              if (!action || api.status() !== 'playing' || api.step(action) === false) return null;
            }
            const events = api.state().events;
            return { status: api.status(), phase: api.phase?.() ?? null,
              events: Array.isArray(events) ? events.map((event) => event?.kind ?? event?.type ?? event) : [] };
          }, step ? planned.trace[step - 1] : null);
          if (!state) throw new Error(`${vpName} seed ${seed}: replay action "${planned.trace[step - 1]}" unavailable at step ${step}`);
          if (step === planned.trace.length && state.status !== planned.status) {
            throw new Error(`${vpName} seed ${seed}: replay ended ${state.status}, planned ${planned.status}`);
          }
          const reasons = stops.has(step) ? [step === planned.trace.length ? 'end' : 'fixed step'] : [];
          for (const visit of visits) {
            if (seen.has(visit)) continue;
            if (visit.kind === 'phase' ? state.phase === visit.id : state.events.includes(visit.id)) {
              seen.add(visit);
              reasons.push(`${visit.kind} ${visit.id}`);
            }
          }
          if (!reasons.length) continue;
          await page.waitForTimeout(700);
          const id = `s${seed}-t${String(step).padStart(3, '0')}-${vpName}`;
          const file = path.join(dir, `${id}.jpg`);
          const buf = await page.screenshot({ path: file, type: 'jpeg', quality: 82 });
          const metrics = await frameMetrics(page);
          shots.push({ id, file: path.relative(pkg.root, file), seed, step, policy, reasons, ...state,
            ...metrics, flatShare: Number((await flatShare(browser, buf)).toFixed(3)), errors: [...errors] });
        }
        const missing = visits.filter((visit) => !seen.has(visit));
        if (missing.length) throw new Error(`${vpName} seed ${seed}: replay never visited ${missing.map(({ kind, id }) => `${kind} ${id}`).join(', ')}`);
      } finally { await game.context.close(); }
    }
  }
  writeFileSync(path.join(dir, 'metrics.json'), JSON.stringify({ round, at: new Date().toISOString(), all, replays, shots }, null, 2));
  return shots;
}

// A round log starts with a fenced json block: {"round", "flagshipDefects", "ratings", "fixed"}.
export function readRounds(pkg) {
  const dir = pkg.path('qa', 'art');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => /^ROUND_\d+\.md$/.test(f)).sort().map((f) => {
    const text = readFileSync(path.join(dir, f), 'utf8');
    const m = text.match(/```json\s*([\s\S]*?)```/);
    let meta = null;
    try { meta = m ? JSON.parse(m[1]) : null; } catch { meta = null; }
    return { file: `qa/art/${f}`, n: Number(f.match(/\d+/)[0]), meta, text };
  });
}

function countReferences(pkg) {
  const p = pkg.path('design', 'references.md');
  if (!existsSync(p)) return { n: 0, missing: true };
  const text = readFileSync(p, 'utf8');
  const n = text.split('\n').filter((l) => /^\s*[-|*]\s*.*(https?:\/\/|design\/refs\/)/.test(l)).length;
  return { n, missing: false };
}

export function artSuite(pkg, { portfolio = false, peers = [] } = {}) {
  const problems = lookProblems(pkg);
  const warnings = [];
  if (!portfolio) {
    if (!existsSync(pkg.path('qa', 'art-review.json')) || !existsSync(pkg.path('design', 'references.md')) ||
        !existsSync(pkg.path('qa', 'art'))) {
      warnings.push('Portfolio art record is optional for this run (reference board, polish rounds and independent review)');
    }
    return {
      status: problems.length ? 'FAIL' : 'PASS',
      summary: [...(problems.length ? problems : ['Declared look checked']), ...warnings.map((warning) => `warning: ${warning}`)].join('; '),
      details: { problems, warnings },
    };
  }
  for (const problem of catalogueProblems(pkg.root, pkg.manifest, peers, warnings)) {
    if (!problems.includes(problem)) problems.push(problem);
  }
  const t = tighten(ART_DEFAULTS, pkg.manifest.art);
  const refs = countReferences(pkg);
  if (refs.missing) problems.push('design/references.md is missing (reference board of real flagship work)');
  else if (refs.n < t.minReferences) problems.push(`reference board has ${refs.n} sources (need ≥ ${t.minReferences} real ones with links or saved images)`);
  const rounds = readRounds(pkg).filter((r) => r.n >= 1);
  const bad = rounds.filter((r) => !r.meta || typeof r.meta.flagshipDefects !== 'number' || !r.meta.ratings);
  if (bad.length) problems.push(`round logs without a valid json header: ${bad.map((r) => r.file).join(', ')}`);
  if (rounds.length < t.minRounds) problems.push(`${rounds.length} polish rounds logged (need ≥ ${t.minRounds})`);
  const tail = rounds.slice(-t.cleanRounds);
  if (rounds.length && !(tail.length === t.cleanRounds && tail.every((r) => r.meta && r.meta.flagshipDefects === 0))) {
    problems.push(`the last ${t.cleanRounds} rounds must each find 0 flagship-level defects`);
  }
  const last = rounds[rounds.length - 1];
  if (last) {
    const mp = path.join(roundDir(pkg, last.n), 'metrics.json');
    if (!existsSync(mp)) problems.push(`round ${last.n} has no shots (run ga art-shots --round ${last.n})`);
    else {
      const m = JSON.parse(readFileSync(mp, 'utf8'));
      if (!m.all) problems.push(`round ${last.n} shots were desktop-only; the final round needs the full set (--all)`);
      const plan = shotPlan(pkg);
      const flat = m.shots.filter((s) => s.flatShare > t.maxFlatShare);
      if (flat.length) problems.push(`${flat.length} shots are mostly flat colour (> ${Math.round(t.maxFlatShare * 100)}%): ${flat.slice(0, 3).map((s) => s.id).join(', ')}`);
      const ov = m.shots.filter((s) => s.textOverlaps.length > t.maxTextOverlaps);
      if (ov.length) problems.push(`${ov.length} shots have overlapping text: ${ov[0].id} (${ov[0].textOverlaps[0]})`);
      const err = m.shots.filter((s) => s.errors.length);
      if (err.length) problems.push(`page errors while shooting ${err[0].id}`);
      if (m.shots.length < plan.seeds.length * plan.steps.length) problems.push('the shot set is incomplete');
      if (pkg.manifest.world?.layout !== 'non-spatial') {
        if (m.shots.every((x) => typeof x.worldShare === 'number')) {
          problems.push(...judgeWorld(m.shots, tighten(WORLD_DEFAULTS, pkg.manifest.world), {
            textDriven: pkg.manifest.notext?.textDriven === true,
          }));
        } else problems.push(`round ${last.n} shots predate the world check; reshoot with ga art-shots --round ${last.n} --all`);
      }
    }
  }
  const rp = pkg.path('qa', 'art-review.json');
  if (!existsSync(rp)) problems.push('no independent art review (qa/art-review.json)');
  else {
    const r = JSON.parse(readFileSync(rp, 'utf8'));
    if (r.session?.buildDigest && r.session.buildDigest !== playableIdentity(pkg.root, pkg.manifest).digest) {
      problems.push('independent art review belongs to an older playable build');
    }
    if (!r.reviewer || r.reviewer === r.builder) problems.push('the art review must come from someone other than the builder');
    if (last && r.round !== last.n) problems.push(`the art review read round ${r.round}, the latest is ${last.n}`);
    if (r.verdict !== 'pass') problems.push(`independent art review verdict: ${r.verdict || 'none'}${r.summary ? ` (${r.summary})` : ''}`);
  }
  return {
    status: problems.length ? 'FAIL' : 'PASS',
    summary: [
      ...(problems.length ? problems.slice(0, 3) : [`${rounds.length} rounds, ${refs.n} references, independent review passed`]),
      ...warnings.map((warning) => `warning: ${warning}`),
    ].join('; '),
    details: { problems, warnings, rounds: rounds.map((r) => ({ n: r.n, ...r.meta })), references: refs.n },
  };
}

export async function referenceArtSuite(pkg, gameContext) {
  const planFile = pkg.path('qa', 'visual-judge.json');
  const reportFile = pkg.path('qa', 'shots', 'visual-judge', 'result.json');
  if (!existsSync(planFile) || !existsSync(reportFile)) {
    return { status: 'NOT_RUN', summary: 'run ga judge for the current build and its style references' };
  }
  try {
    return await verifyVisualJudge({ planFile, reportFile, evidenceRoot: pkg.evidenceRoot ?? pkg.root, game: gameContext() });
  } catch (error) {
    return { status: 'FAIL', summary: error.message };
  }
}

const dimensions = ({ width, height }) => [width, height];
const VISUAL_EVIDENCE = Object.freeze({
  desktopZh: dimensions(DEFAULT_VIEWS.desktop), desktopEn: dimensions(DEFAULT_VIEWS.desktop),
  phoneZh: dimensions(DEFAULT_VIEWS.phone), phoneEn: dimensions(DEFAULT_VIEWS.phone),
  midPlay: null, result: null,
});

export async function visualEvidenceProblems(root, evidence, locales, manifest = {}) {
  const openings = evidence?.openings;
  const requested = locales ?? Object.keys(openings ?? {});
  const localized = openings !== undefined || manifest.platforms !== undefined ||
    (manifest.orientation !== undefined && manifest.orientation !== 'any') ||
    (locales && (locales.length !== 2 || !locales.includes('en') || !locales.includes('zh-CN')));
  const captures = localized ? [
    ...requested.flatMap((lang) => gamePlatforms(manifest).map((platform) =>
      [`openings.${lang}.${platform}`, dimensions(platformViewport(manifest, platform)), openings?.[lang]?.[platform]])),
    ['midPlay', null, evidence?.midPlay], ['result', null, evidence?.result],
  ] : Object.entries(VISUAL_EVIDENCE).map(([key, dimensions]) => [key, dimensions, evidence?.[key]]);

  const files = new Set();
  const digests = new Set();
  const problems = localized && !requested.length ? ['opening screenshots need locale keys'] : [];
  for (const [key, dimensions, name] of captures) {
    if (typeof name !== 'string' || !name.startsWith('qa/') || files.has(name) ||
      !/\.(png|jpe?g|webp)$/i.test(name)) {
      problems.push(`${key} needs a distinct local QA screenshot`);
      continue;
    }
    files.add(name);
    try {
      const bytes = await packageBytes(root, name);
      const digest = sha256(bytes);
      if (digests.has(digest)) throw new Error('duplicates another review screenshot');
      digests.add(digest);
      const { width, height, format, pages } = await (await sharp(bytes, { limitInputPixels: 16_000_000 })).metadata();
      if (!['png', 'jpeg', 'webp'].includes(format) || (pages ?? 1) !== 1) throw new Error('expected a still image');
      if (dimensions && (width !== dimensions[0] || height !== dimensions[1])) {
        throw new Error(`expected ${dimensions.join('×')}`);
      }
    } catch (error) {
      problems.push(`${key}: ${error.message}`);
    }
  }
  return problems;
}

// The v2 portfolio review ties the independent verdict to the current screenshots and chosen kit.
export async function reviewedLook(pkg) {
  const warnings = [];
  const problems = lookProblems(pkg, warnings);
  const file = 'qa/art-review.json';
  const report = await packageJSON(pkg.evidenceRoot ?? pkg.root, file).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  const details = { problems, warnings, evidence: report?.visualEvidence };
  if (problems.length) return { status: 'FAIL', summary: problems.join('; '), details };
  const current = playableIdentity(pkg.root, pkg.manifest).digest;
  if (pkg.manifest.style?.source === 'project') {
    const definition = await projectStyle(pkg).catch((error) => ({ error: error.message }));
    if (definition.error) return { status: 'FAIL', summary: definition.error, details };
    details.projectStyleDigest = definition.digest;
    if (report?.projectStyleDigest !== definition.digest) {
      return { status: 'NOT_RUN', summary: 'Review the current project style definition and playable build', details };
    }
  }
  if (report?.session?.buildDigest !== current || !nonblank(report.reviewer) || !nonblank(report.builder) ||
    report.reviewer.trim().toLowerCase() === report.builder.trim().toLowerCase() ||
    report.visualReviewerDecided !== true || !['pass', 'fail'].includes(report.verdict)) {
    return { status: 'NOT_RUN', summary: 'Needs the visual reviewer’s decision on of the current playable build', details };
  }
  problems.push(...await visualEvidenceProblems(pkg.evidenceRoot ?? pkg.root, report.visualEvidence, pkg.languages?.locales ?? PORTFOLIO_LOCALES, pkg.manifest));
  if (problems.length) return { status: 'NOT_RUN', summary: problems.join('; '), details };
  return { status: report.verdict === 'pass' ? 'PASS' : 'FAIL', summary: report.summary || 'Visual reviewer decided on the current build', details };
}

// One page for the person: references, then every shot across rounds, then the round logs.
export function buildBoard(pkg) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const refsDir = pkg.path('design', 'refs');
  const refs = existsSync(refsDir) ? readdirSync(refsDir).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)) : [];
  const roundsDirs = existsSync(pkg.path('qa', 'art')) ? readdirSync(pkg.path('qa', 'art')).filter((d) => /^r\d+$/.test(d)).sort() : [];
  const byShot = new Map();
  for (const d of roundsDirs) {
    const mp = pkg.path('qa', 'art', d, 'metrics.json');
    if (!existsSync(mp)) continue;
    for (const s of JSON.parse(readFileSync(mp, 'utf8')).shots) {
      if (!byShot.has(s.id)) byShot.set(s.id, []);
      byShot.get(s.id).push({ round: d, ...s });
    }
  }
  const rounds = readRounds(pkg);
  const video = ['recording.json', ...roundsDirs.map((round) => `${round}/recording.json`)].flatMap((relative) => {
    const file = pkg.path('qa', 'video', relative);
    if (!existsSync(file)) return [];
    const recording = JSON.parse(readFileSync(file, 'utf8'));
    const link = path.relative(pkg.path('qa', 'art'), path.join(path.dirname(file), recording.contactSheetHtml || 'contact-sheet.html'));
    const input = recording.input === 'trusted' ? '真实操作' : 'API 回放';
    return [`<li><a href="${esc(link)}">${esc(relative)}</a> · ${input} · ${recording.audio ? '有声音' : '无声'}${recording.audioCompanion ? ' · 有独立声音证据' : ''}</li>`];
  }).join('');
  const rel = (f) => path.relative(pkg.path('qa', 'art'), pkg.path(f));
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${esc(pkg.manifest.title)} · 美术对照</title>
<style>body{margin:0;background:#f4ead8;color:#2b2118;font:18px/1.5 "PingFang SC",system-ui,sans-serif}main{padding:24px 32px}
h1{margin:0 0 4px}h2{margin:28px 0 8px}.row{display:flex;gap:10px;overflow-x:auto;padding-bottom:8px}
figure{margin:0;flex:0 0 auto}figure img{height:240px;border:2px solid #2b2118;border-radius:6px;display:block}
figcaption{font-size:16px;color:#4a3b2c}.log{background:#fbf5ea;border:2px solid #2b2118;border-radius:8px;padding:12px 16px;white-space:pre-wrap;font-size:16px}</style>
</head><body><main><h1>${esc(pkg.manifest.title)} · 美术对照</h1><p>参照在最上面；每一行是同一个镜头在各轮的样子（左旧右新）；最下面是各轮日志。</p>
<h2>参照板（design/refs）</h2><div class="row">${refs.map((f) => `<figure><img src="${esc(path.relative(pkg.path('qa', 'art'), path.join(refsDir, f)))}"><figcaption>${esc(f)}</figcaption></figure>`).join('') || '<p>还没有参照图。</p>'}</div>
${video ? `<h2>实机录像</h2><ul>${video}</ul>` : ''}
${[...byShot.entries()].map(([id, list]) => `<h2>${esc(id)}</h2><div class="row">${list.map((s) => `<figure><img src="${esc(rel(s.file))}"><figcaption>${esc(s.round)} · 平涂 ${Math.round(s.flatShare * 100)}%${s.textOverlaps.length ? ` · 文字重叠 ${s.textOverlaps.length}` : ''}</figcaption></figure>`).join('')}</div>`).join('')}
<h2>轮次日志</h2>${rounds.map((r) => `<div class="log">${esc(r.text)}</div>`).join('<br>') || '<p>还没有轮次日志。</p>'}
</main></body></html>`;
  const out = pkg.path('qa', 'art', 'board.html');
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, html);
  return out;
}

// Give players a scene that fills most of the screen, actions anchored to objects and short text.
const WORLD_DEFAULTS = { minWorldDesktop: 0.6, minWorldPhone: 0.5, minWorldAny: 0.45,
  minActionsInWorld: 0.6, maxWordsMedian: 80, maxWordsAny: 140 };
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; };

export function judgeWorld(shots, t = WORLD_DEFAULTS, { textDriven = false } = {}) {
  const problems = [];
  const by = (vp) => shots.filter((s) => s.id.endsWith(`-${vp}`));
  for (const [vp, min] of [['desktop', t.minWorldDesktop], ['phone', t.minWorldPhone]]) {
    const xs = by(vp);
    if (!xs.length) continue;
    const m = median(xs.map((s) => s.worldShare));
    if (m < min) problems.push(`${vp}: the game world fills ${Math.round(m * 100)}% of the screen (median; need ≥ ${Math.round(min * 100)}%); increase the visible world area`);
  }
  const thin = shots.filter((s) => s.worldShare < t.minWorldAny);
  if (thin.length) problems.push(`${thin.length} shots have under ${Math.round(t.minWorldAny * 100)}% world: ${thin.slice(0, 3).map((s) => s.id).join(', ')}`);
  const acts = shots.reduce((n, s) => n + (s.actions || 0), 0);
  const inWorld = shots.reduce((n, s) => n + (s.actionsInWorld || 0), 0);
  if (acts && inWorld / acts < t.minActionsInWorld) problems.push(`${Math.round((100 * inWorld) / acts)}% of actions sit on things in the world (need ≥ ${Math.round(t.minActionsInWorld * 100)}%); the rest are buttons on panels or cards`);
  if (!textDriven) {
    const words = shots.map((s) => s.words ?? 0);
    if (median(words) > t.maxWordsMedian) problems.push(`median ${median(words)} words on screen (need ≤ ${t.maxWordsMedian}); show it in the world instead of telling it`);
    const wordy = shots.filter((s) => (s.words ?? 0) > t.maxWordsAny);
    if (wordy.length) problems.push(`${wordy.length} shots carry over ${t.maxWordsAny} words: ${wordy.slice(0, 3).map((s) => `${s.id} (${s.words})`).join(', ')}`);
  }
  return problems;
}

// Fast early check for `ga validate`: replays the informed agent on one seed at desktop and phone,
// measuring at the start, a few steps in, and mid-game. No screenshots.
export async function worldSuite(ctx) {
  const { pkg, browser, base } = ctx;
  const t = tighten(WORLD_DEFAULTS, pkg.manifest.world);
  const shots = [];
  const problems = [];
  for (const vpName of gamePlatforms(pkg.manifest)) {
    const vp = platformViewport(pkg.manifest, vpName);
    const seed = shotPlan(pkg).seeds[0];
    for (const lang of pkg.languages.locales.length ? pkg.languages.locales : [undefined]) {
      const { page, context, agentReady, httpStatus, readinessError, errors } = await openGame(browser, pkg, base,
        { seed, lang, fast: false, viewport: { width: vp.width, height: vp.height } });
      try {
        if (!agentReady) return { status: 'NOT_RUN', summary: `${vpName} browser agent unavailable (HTTP ${httpStatus}): ${readinessError}`, details: { errors } };
        const episode = await page.evaluate(([o, s]) => window.__GA_AGENTS__.episode('informed', s, { ...o, keepTrace: true }), [pkg.playtest, seed]);
        const { trace, error } = episode;
        if (error || !trace.length) return { status: 'FAIL', summary: error ?? 'no world replay actions', details: { seed, lang, vpName } };
        await page.evaluate((s) => window.__GA__.reset(s), seed);
        const stops = [...new Set([0, 3, 10, Math.floor(trace.length / 2)].map((x) => Math.min(x, trace.length - 1)))].sort((a, b) => a - b);
        let at = 0;
        for (const stop of stops) {
          while (at < stop) {
            const id = trace[at++];
            const replayed = await page.evaluate((id) => {
              const api = window.__GA__;
              const action = api.legalActions().find((x) => x.id === id);
              return Boolean(action && api.step(action) !== false);
            }, id);
            if (!replayed) return { status: 'FAIL', summary: `world replay did not accept "${id}"`, details: { seed, lang, vpName, stop } };
          }
          await page.waitForTimeout(400);
          const m = await frameMetrics(page);
          shots.push({ id: `s${seed}-t${String(stop).padStart(3, '0')}-${lang ?? 'opening'}-${vpName}`, lang,
            worldShare: Number(m.worldShare.toFixed(3)), actions: m.actions, actionsInWorld: m.actionsInWorld, words: m.words });
        }
      } finally { await context.close(); }
    }
  }
  const textDriven = pkg.manifest.notext?.textDriven === true;
  const checks = {};
  if (textDriven) checks.words = { status: 'NOT_APPLICABLE', summary: 'ga.json declares a text-driven mechanic' };
  if (isCanvasOnly(pkg.manifest)) checks.actions = { status: 'NOT_APPLICABLE', summary: 'Canvas controls are exercised through the live input witness' };
  else if (!shots.some(({ actions }) => actions)) problems.push('no visible world actions sampled');
  for (const lang of new Set(shots.map((shot) => shot.lang))) {
    problems.push(...judgeWorld(shots.filter((shot) => shot.lang === lang), t, { textDriven })
      .map((problem) => lang ? `${lang}: ${problem}` : problem));
  }
  const med = median(shots.map((s) => s.worldShare));
  return { status: problems.length ? 'FAIL' : 'PASS',
    summary: problems.length ? problems.slice(0, 2).join('; ') : `world ${Math.round(med * 100)}% of screen, actions in the world, median ${median(shots.map((s) => s.words))} words`,
    details: { problems, shots, thresholds: t, checks } };
}

// Declared look and distance from the other registered games. Two phrases count as
// the same when they share at least half their words, so rewording does not make a clone distinct.
const LOOK_AXES = ['stylisation', 'palette', 'camera', 'conceit'];
const lookSchema = JSON.parse(readFileSync(new URL('../../kits/schemas/ga.schema.json', import.meta.url), 'utf8')).properties.look;
const nonblank = (value) => typeof value === 'string' && value.trim().length > 0;
const words = (x) => new Set(String(x || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1));
export function sameLook(a, b) {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return false;
  const inter = [...A].filter((w) => B.has(w)).length;
  return inter / Math.min(A.size, B.size) >= 0.5;
}

const CATALOGUE_AXES = {
  setting: 'setting/place',
  era: 'era',
  coreVerb: 'core verb',
  layout: 'camera/layout',
  paletteFamily: 'palette family',
};
const catalogueKeys = Object.keys(CATALOGUE_AXES);
const axisId = (value) => typeof value === 'string' ? value.normalize('NFKC').trim().toLowerCase() : '';
const validAxis = (value) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) &&
  !/^(?:other|unknown|unset|none|default|placeholder|sample|tbd)(?:-|$)/.test(value);
const missingCatalogueAxes = (profile) => catalogueKeys.filter((key) => !validAxis(axisId(profile?.[key])));
const titleSegmenter = new Intl.Segmenter('zh', { granularity: 'word' });
const titleStopWords = new Set(['a', 'an', 'and', 'for', 'in', 'of', 'the', 'to', '与', '的', '之', '和']);
function titleWords(title) {
  return new Set([...titleSegmenter.segment(axisId(title))]
    .filter(({ isWordLike, segment }) => isWordLike && !titleStopWords.has(segment))
    .map(({ segment }) => segment));
}

const STARTER_MARKER = 'GA-STARTER-SAMPLE';
const starterBody = (source) => source.replace(/^\/\/ GA-STARTER-SAMPLE[^\n]*\n/, '').trim();
const starterRules = new Set([
  ...['browser', 'realtime', 'scene', '3d', 'starter-godot', 'starter-unity']
    .map((name) => `harness/kits/engine-templates/${name}`),
].map((dir) => new URL(`../../../${dir}/game/rules.js`, import.meta.url))
  .filter(existsSync).map((file) => starterBody(readFileSync(file, 'utf8'))));

function hasStarterSample(root, manifest) {
  if (Object.hasOwn(manifest, 'starterSample')) return true;
  const rulesFile = path.join(root, 'game', 'rules.js');
  if (!lstatSync(rulesFile, { throwIfNoEntry: false })?.isFile()) return false;
  const rules = readFileSync(rulesFile, 'utf8');
  return rules.includes(STARTER_MARKER) || starterRules.has(starterBody(rules));
}

const starterProblem = 'template sample is still present; replace the sample rules, scene and locale copy, then remove ga.json starterSample';

export function catalogueProblems(root, manifest, peers = [], warnings = []) {
  const problems = [];
  if (hasStarterSample(root, manifest)) problems.push(starterProblem);
  const profile = manifest.catalogue;
  const missing = missingCatalogueAxes(profile);
  if (missing.length) problems.push(`ga.json catalogue needs canonical IDs for ${missing.join(', ')} (see harness/README.md)`);
  const title = titleWords(manifest.title);
  if (!title.size) problems.push('ga.json title must contain a word for catalogue comparison');

  for (const { manifest: peer, name } of peers) {
    const matches = catalogueKeys.flatMap((key) => {
      const value = axisId(profile?.[key]);
      return validAxis(value) && value === axisId(peer.catalogue?.[key]) ? [`${CATALOGUE_AXES[key]} (${value})`] : [];
    });
    const shared = [...titleWords(peer.title)].filter((word) => title.has(word)).sort();
    if (shared.length) matches.push(`title words (${shared.join(', ')})`);
    if (matches.length >= 3) {
      problems.push(`catalogue matches ${name} on ${matches.length}/6 axes: ${matches.join(', ')}; make the games differ on at least four axes`);
    }
  }
  const look = manifest.look;
  if (look) {
    const style = axisId(look.style);
    const painterly = style === 'painterly-realistic' ? [manifest.id] : [];
    for (const { manifest: peer, name } of peers) {
      if (!peer.look) continue;
      const peerStyle = axisId(peer.look.style);
      if (peerStyle === 'painterly-realistic') painterly.push(name);
      if (style && style === peerStyle) {
        problems.push(`look.style "${style}" is already used by catalogue entry ${name}`);
      }
      const same = LOOK_AXES.filter((key) => sameLook(look[key], peer.look[key]));
      if (same.length > 2) problems.push(`the look matches ${name} on ${same.join(', ')}; differ on at least two axes`);
    }
    if (painterly.length > 1) warnings.push(`painterly-realistic appears more than once in this catalogue (${painterly.join(', ')})`);
  }
  return problems;
}

export function lookProblems(pkg) {
  const look = pkg.manifest.look;
  const problems = [];
  const missing = LOOK_AXES.filter((key) => {
    const value = look?.[key];
    if (key === 'palette' && Array.isArray(value)) return !value.length || !value.every(nonblank);
    return !nonblank(value);
  });
  if (missing.length) problems.push(`ga.json "look" needs ${missing.join(', ')} (ga-art-direction §4)`);
  for (const [key, { enum: values }] of Object.entries(lookSchema.properties)) {
    if (key === 'style' && pkg.manifest.style?.source === 'project' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(look?.style ?? '')) continue;
    if (values && !values.includes(look?.[key])) problems.push(`ga.json look.${key} must be one of: ${values.join(', ')}`);
  }
  if (hasStarterSample(pkg.root, pkg.manifest)) problems.unshift(starterProblem);
  return problems;
}
