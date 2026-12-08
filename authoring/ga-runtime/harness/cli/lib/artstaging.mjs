// Live staging regressions. The art suite retains its independent review and
// frame checks; this probe watches the actor and the decision at input speed.
import { artViewport } from './art.mjs';
import { gamePlatforms, orient, platformSkipped, platformViewport, VIEWPORTS } from './presentation.mjs';
import { openGame } from './runtime.mjs';

const LIMITS = {
  faceShare: .5, actorShare: .3, targetShare: .35,
  contactShare: .05, contactPixels: 2, rootShare: .35, rootHeightsPerSecond: 8,
  responseMs: 300, watchMs: 700, maxFrameGapMs: 80,
};
const GROUNDING_HELP = 'declare art.staging.cases with painted contacts and roots from __GA_ART_STAGE__, or declare art.staging.grounding "not-applicable" with a reason';

function configurations(pkg) {
  const languages = pkg.manifest.i18n ?? pkg.languages;
  const { phone, landscape } = languages?.viewports ?? {};
  const platforms = gamePlatforms(pkg.manifest);
  const { orientation } = pkg.manifest;
  const devices = {};
  if (platforms.includes('desktop')) devices.desktop = artViewport(pkg.manifest, 'desktop');
  if (platforms.includes('phone')) {
    devices.phone = orient({ ...platformViewport(pkg.manifest, 'phone'), ...phone }, orientation);
    devices.narrow = orient(VIEWPORTS.narrow, orientation);
    if (devices.phone.width === devices.narrow.width && devices.phone.height === devices.narrow.height) delete devices.narrow;
    if (landscape && orientation !== 'portrait') devices.landscape = landscape === true ? orient(VIEWPORTS.phone, 'landscape') : landscape;
  }
  const locales = languages?.locales?.length ? languages.locales : [undefined];
  return Object.entries(devices).flatMap(([viewport, size]) => locales.map((lang) => ({ viewport, size, lang })));
}

const label = (value) => typeof value === 'string' && value.trim().length > 0;

function groundingDeclaration(pkg) {
  const staging = pkg.manifest.art?.staging;
  if (staging === undefined) return {};
  const { cases, grounding, reason } = staging ?? {};
  if (grounding === 'not-applicable') {
    if (Object.hasOwn(staging, 'cases') || !label(reason) || /[\r\n\u2028\u2029]/u.test(reason)) {
      throw new Error('art.staging.grounding "not-applicable" requires a one-line reason and no cases');
    }
    return { notApplicable: reason };
  }
  if (staging && (Object.hasOwn(staging, 'grounding') || Object.hasOwn(staging, 'reason'))) {
    throw new Error(GROUNDING_HELP);
  }
  if (!Array.isArray(cases) || !cases.length || new Set(cases.map((row) => row?.id)).size !== cases.length ||
      !cases.every((row) => label(row?.id) && label(row.actor) && label(row.action) &&
        Number.isSafeInteger(row.seed) && Array.isArray(row.prefix) && row.prefix.every(label))) {
    throw new Error('art.staging.cases needs unique IDs, actor IDs, action IDs, integer seeds and prefix action arrays');
  }
  return { cases };
}

async function legacyCases(page, { manifest, playtest }) {
  const seed = manifest.shots?.seeds?.[0] ?? 1001;
  return page.evaluate(({ seed, playtest }) => {
    const runs = ['informed', 'idle'].map((policy) => window.__GA_AGENTS__.episode(policy, seed, { ...playtest, keepTrace: true }));
    const cases = [];
    const seen = new Set();
    for (const [runIndex, run] of runs.entries()) {
      if (run.error || !run.trace.length) continue;
      if (runIndex && run.status !== 'lost') continue;
      const picks = runIndex ? [run.trace.length - 1] : [0, Math.floor(run.trace.length / 2), run.trace.length - 1];
      for (const index of picks) {
        const prefix = run.trace.slice(0, index), action = run.trace[index];
        const key = JSON.stringify([prefix, action]);
        if (seen.has(key)) continue;
        seen.add(key);
        cases.push({ id: `${runIndex ? 'idle' : 'informed'}-${index + 1}`, seed, prefix, action });
      }
    }
    return cases;
  }, { seed, playtest });
}

// This function is serialized into the verification browser. Record on animation frames after drawing,
// and start the reaction clock at the real pointer event, before the game's handler.
function armStagingProbe({ scenario, limits }) {
  const game = window.__GA__;
  const selector = '[data-ga-hud], [data-ga-life-speech], [data-ga-art-panel], [data-ga-action], [data-ga-art-occluder], [data-ga-feedback]';
  const sceneSelector = '[data-ga-world], [data-ga-art-stage]';
  const mediaSelector = 'canvas, img, svg, video';
  const forceHitTest = document.createElement('style');
  forceHitTest.textContent = `:is(${selector}, ${sceneSelector}, ${mediaSelector}, [data-ga-art-actor]), :is(${selector}) * { pointer-events: auto !important }`;
  const problems = { A15: new Map(), A16: new Map() };
  const keepWorst = (check, key, row, value) => {
    if (!problems[check].has(key) || problems[check].get(key).value < value) {
      problems[check].set(key, { ...row, value });
    }
  };
  const point = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y);
  const rect = (r) => point(r) && Number.isFinite(r.width) && Number.isFinite(r.height) && r.width > 0 && r.height > 0;
  const visible = (el) => el?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const contains = (r, x, y) => x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height;
  const onscreen = (r) => r.x < innerWidth && r.y < innerHeight && r.x + r.width > 0 && r.y + r.height > 0;
  const name = (el) => el.id ? '#' + el.id : el.tagName.toLowerCase() + [...el.classList].map((c) => '.' + c).join('');

  function paintRegions(layers) {
    const found = new Map();
    const style = new Map();
    function css(el) {
      if (!style.has(el)) style.set(el, getComputedStyle(el));
      return style.get(el);
    }
    function opacity(el) {
      let value = 1;
      for (let node = el; node; node = node.parentElement) value *= Number(css(node).opacity);
      return value;
    }
    function alpha(color) {
      if (color === 'transparent') return 0;
      const match = color.match(/^rgba\([^)]+,\s*([\d.]+)\)$/) ?? color.match(/\/\s*([\d.]+)(%)?\s*\)$/);
      return match ? Number(match[1]) / (match[2] ? 100 : 1) : 1;
    }
    function add(el, box) {
      if (!rect(box) || !onscreen(box)) return;
      if (!found.has(el)) found.set(el, []);
      found.get(el).push(box);
    }
    const members = new Set([...document.querySelectorAll(selector)]
      .flatMap((el) => [el, ...el.querySelectorAll('*')]));
    const range = document.createRange();
    for (const el of members) {
      if (layers.has(el) || !visible(el) || opacity(el) < .5 || el.closest('svg') !== null && el.tagName.toLowerCase() !== 'svg') continue;
      const s = css(el);
      const box = el.getBoundingClientRect();
      if (s.display === 'contents') continue;
      if (alpha(s.backgroundColor) * opacity(el) >= .5 || s.backgroundImage !== 'none' ||
          el.matches(mediaSelector) || el.hasAttribute('data-ga-art-occluder')) add(el, box);
      if (alpha(s.color) === 0) continue;
      for (const node of el.childNodes) {
        if (node.nodeType !== Node.TEXT_NODE || !node.textContent.trim()) continue;
        range.selectNodeContents(node);
        for (const line of range.getClientRects()) add(el, line);
      }
    }
    return found;
  }

  function occlusion(region, layer, regions) {
    const covering = new Set();
    let covered = 0, visiblePoints = 0;
    for (let row = 0; row < 5; row++) {
      for (let column = 0; column < 5; column++) {
        const x = region.x + region.width * (column + .5) / 5;
        const y = region.y + region.height * (row + .5) / 5;
        if (x < 0 || x >= innerWidth || y < 0 || y >= innerHeight) continue;
        visiblePoints++;
        const stack = document.elementsFromPoint(x, y);
        // An ancestor's background paints below its descendants.
        const depth = stack.indexOf(layer);
        const blocker = stack.slice(0, depth === -1 ? 0 : depth).find((el) =>
          !el.contains(layer) && regions.get(el)?.some((box) => contains(box, x, y)));
        if (blocker) {
          covered++;
          covering.add(name(blocker));
        }
      }
    }
    return { share: visiblePoints ? covered / visiblePoints : 0, covering: [...covering] };
  }

  function legacySubjects(life) {
    const world = [...document.querySelectorAll('[data-ga-world]')].find(visible) ??
      [...document.querySelectorAll('[data-ga-art-stage]')].find(visible);
    if (!world) return [];
    const box = world.getBoundingClientRect();
    const actorLayers = [...world.querySelectorAll('canvas, [data-ga-art-actor]')]
      .filter((el) => visible(el) && !el.closest(selector))
      .map((el) => ({ el, box: el.getBoundingClientRect() }))
      .sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height);
    return life.filter((actor) => labelInPage(actor.id) && Number.isFinite(actor.height) && actor.height >= 8 && point(actor))
      .map((actor) => {
        const x = box.x + actor.x, y = box.y + actor.y, h = actor.height;
        const layer = actorLayers.find((a) => contains(a.box, x, y + h * .25))?.el ?? world;
        return { id: actor.id, kind: 'actor', layer, face: { x: x - h * .14, y, width: h * .28, height: h * .25 } };
      });
  }

  function labelInPage(id) {
    return typeof id === 'string' && id.trim().length > 0;
  }

  let measured = 0, focal = false, grounded = 0, continuous = 0;
  let badWitness = false, firstReaction = null, maxResponseGap = 0;
  let previous, before = new Map();
  function frame(ms) {
    const life = window.__GA_LIFE__?.()?.actors ?? [];
    const stage = scenario.actor ? window.__GA_ART_STAGE__?.() : null;
    let subjects = scenario.actor ? [] : legacySubjects(life);
    if (scenario.actor) {
      if (!labelInPage(stage?.scene) || !Array.isArray(stage.subjects)) {
        badWitness = true;
        return;
      }
      const ids = new Set();
      for (const subject of stage.subjects) {
        const actor = subject?.kind === 'actor';
        const layer = subject?.layer instanceof Element ? subject.layer : null;
        const validRoot = point(subject?.root) && (subject.root.z === undefined || Number.isFinite(subject.root.z));
        if (!labelInPage(subject?.id) || ids.has(subject.id) || !['actor', 'target'].includes(subject.kind) ||
            !rect(subject.bounds) || !visible(layer) || actor && (!rect(subject.face) ||
              !validRoot || !Number.isFinite(subject.height) || subject.height <= 0 ||
              subject.contact !== null && (!point(subject.contact?.point) || !point(subject.contact?.surface)))) {
          badWitness = true;
          continue;
        }
        ids.add(subject.id);
        subjects.push({ ...subject, layer });
      }
    }

    const geometry = subjects.filter((s) => onscreen(s.bounds ?? s.face));
    const regions = paintRegions(new Set(geometry.map(({ layer }) => layer)));
    const blocked = new Set();
    document.head.append(forceHitTest);
    try {
      for (const s of geometry) {
        for (const [part, region, threshold] of [
          ['face', s.face, limits.faceShare],
          [s.kind, s.bounds, s.kind === 'target' ? limits.targetShare : limits.actorShare],
        ]) {
          if (!region) continue;
          const { share, covering } = occlusion(region, s.layer, regions);
          if (share < threshold) continue;
          if (part !== 'target') blocked.add(s.id);
          keepWorst('A15', `${s.id}/${part}`, { subject: s.id, part, covering, ms, share, threshold }, share);
        }
      }
    } finally { forceHitTest.remove(); }
    if (geometry.length) measured++;
    const actor = geometry.find(({ id, kind }) => id === scenario.actor && kind === 'actor');
    if (actor) focal = true;

    const actors = geometry.filter(({ kind }) => kind === 'actor');
    if (stage) {
      for (const s of actors) {
        if (s.contact === null) continue;
        const { point: p, surface } = s.contact;
        const distance = Math.hypot(p.x - surface.x, p.y - surface.y);
        const threshold = Math.max(limits.contactPixels, limits.contactShare * s.bounds.height);
        if (s === actor && ms <= 0) grounded++;
        if (distance > threshold) keepWorst('A16', `${s.id}/contact`,
          { subject: s.id, issue: 'foot/contact separates from surface', ms, distance, threshold }, distance);
      }
      if (previous?.scene === stage.scene && ms > previous.ms && ms - previous.ms <= limits.maxFrameGapMs) {
        for (const s of actors) {
          const prior = previous.actors.get(s.id);
          if (!prior) continue;
          const { x, y, z = 0 } = s.root;
          const distance = Math.hypot(x - prior.root.x, y - prior.root.y, z - (prior.root.z ?? 0)) / prior.height;
          const threshold = Math.max(limits.rootShare, limits.rootHeightsPerSecond * (ms - previous.ms) / 1000);
          if (s === actor && ms > 0) continuous++;
          if (distance > threshold) keepWorst('A16', `${s.id}/root`,
            { subject: s.id, issue: 'root jumps within the same shot (actor heights)', ms, distance, threshold }, distance / threshold);
        }
      }
    }
    previous = { scene: stage?.scene, ms, actors: new Map(actors.map((s) => [s.id, s])) };
    if (ms <= 0) {
      before = new Map(life.map((entry) => [entry.id, entry.revision]));
    } else if (firstReaction === null) {
      const reacting = life.find((a) => (!scenario.actor || a.id === scenario.actor) &&
        a.action === scenario.action && Number.isInteger(a.revision) && a.revision > (before.get(a.id) ?? -1) &&
        a.state !== 'idle' && !blocked.has(a.id) && actors.some((s) => s.id === a.id));
      if (reacting) firstReaction = { actor: reacting.id, ms };
    }
  }

  window.__GA_ART_PROBE__ = new Promise((resolve, reject) => {
    const initial = JSON.stringify(game.state());
    const noTarget = () => finish({ inputError: 'no clickable target for sampled action' });
    let timeout = setTimeout(() => finish({ inputError: 'pointer did not reach the sampled action' }), 2500);
    let raf;
    function finish(extra = {}) {
      clearTimeout(timeout);
      cancelAnimationFrame(raf);
      window.removeEventListener('pointerdown', start, true);
      window.removeEventListener('ga-art-no-target', noTarget);
      resolve({ measured, focal, grounded, continuous, badWitness, firstReaction, maxResponseGap,
        problems: Object.fromEntries(Object.entries(problems).map(([key, rows]) => [key, [...rows.values()]])), ...extra });
    }
    try { frame(0); } catch (error) { reject(error); return; }
    function start(event) {
      if (!event.isTrusted || event.target.closest('[data-ga-action]')?.dataset.gaAction !== scenario.action) return;
      clearTimeout(timeout);
      window.removeEventListener('pointerdown', start, true);
      timeout = setTimeout(() => finish({ inputError: 'staging frames did not complete after input' }), limits.watchMs + 2500);
      const started = performance.now();
      let previousTime = 0;
      function sample() {
        const ms = performance.now() - started;
        if (previousTime < limits.responseMs) maxResponseGap = Math.max(maxResponseGap, ms - previousTime);
        previousTime = ms;
        try {
          frame(ms);
          if (ms < limits.watchMs) raf = requestAnimationFrame(sample);
          else finish({ changed: JSON.stringify(game.state()) !== initial });
        } catch (error) {
          reject(error);
          finish();
        }
      }
      raf = requestAnimationFrame(sample);
    }
    window.addEventListener('pointerdown', start, true);
    window.addEventListener('ga-art-no-target', noTarget, { once: true });
  });
}

async function playCase(page, scenario) {
  try {
    await page.evaluate(async ({ seed, prefix }) => {
      const game = window.__GA__;
      game.reset(seed);
      for (const id of prefix) {
        const action = game.legalActions().find((candidate) => candidate.id === id);
        if (!action || game.step(action) === false) throw new Error(`illegal prefix action "${id}"`);
      }
      await Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, 500))]);
    }, scenario);
    // Let responsive placement and the last prefix action settle before measuring.
    await page.waitForTimeout(scenario.prefix.length ? 720 : 180);
    const target = await page.evaluate((action) => {
      if (!window.__GA__.legalActions().some(({ id }) => id === action)) return null;
      for (const el of document.querySelectorAll('[data-ga-action]')) {
        if (el.dataset.gaAction !== action || el.matches(':disabled,[aria-disabled="true"]')) continue;
        const r = el.getBoundingClientRect();
        for (const [u, v] of [[.5, .5], [.25, .5], [.75, .5], [.5, .25], [.5, .75]]) {
          const x = r.x + u * r.width, y = r.y + v * r.height;
          if (el.contains(document.elementFromPoint(x, y))) return { x, y };
        }
      }
      return null;
    }, scenario.action);
    await page.evaluate(armStagingProbe, { scenario, limits: LIMITS });
    if (target) await page.mouse.click(target.x, target.y);
    // Keep the decision-frame occlusion even if its action cannot be reached.
    return await page.evaluate((clickable) => {
      if (!clickable) window.dispatchEvent(new Event('ga-art-no-target'));
      return window.__GA_ART_PROBE__;
    }, Boolean(target));
  } catch (error) {
    return { inputError: error.message.split('\n')[0] };
  }
}

export async function artStagingChecks({ pkg, browser, base }) {
  const checks = Object.fromEntries(['A15', 'A16', 'A17'].map((id) => [id, { problems: [], unavailable: [] }]));
  const cases = [];
  let declaration;
  try { declaration = groundingDeclaration(pkg); } catch (error) {
    return { status: 'FAIL', summary: error.message, details: { checks, cases } };
  }
  let plan = declaration.cases;
  const declared = plan !== undefined;
  const { notApplicable } = declaration;
  const undeclared = !declared && notApplicable === undefined;
  const unavailable = (ids, where, reason) => {
    for (const id of ids) checks[id].unavailable.push({ ...where, reason });
  };
  if (undeclared) unavailable(['A16'], {}, GROUNDING_HELP);

  for (const { viewport, lang, size } of configurations(pkg)) {
    const { width, height } = size;
    const where = { viewport, width, height, locale: lang ?? 'default' };
    const game = await openGame(browser, pkg, base, {
      seed: plan?.[0]?.seed ?? pkg.manifest.shots?.seeds?.[0] ?? 1001,
      fast: false, viewport: { width, height }, lang,
    });
    try {
      if (!game.agentReady) {
        unavailable(Object.keys(checks), where, game.readinessError ?? 'browser agent unavailable');
        continue;
      }
      plan ??= await legacyCases(game.page, pkg);
      if (!plan.length) unavailable(Object.keys(checks), where, 'no replay action to sample');
      for (const scenario of plan) {
        const location = { ...where, case: scenario.id, seed: scenario.seed, action: scenario.action, prefix: scenario.prefix };
        const row = await playCase(game.page, scenario);
        const { problems, ...counts } = row;
        cases.push({ ...location, ...counts });
        for (const id of ['A15', 'A16']) {
          for (const problem of problems?.[id] ?? []) checks[id].problems.push({ ...location, ...problem });
        }
        if (!row.measured || declared && (!row.focal || row.badWitness)) {
          unavailable(['A15'], location, 'missing or invalid painted subject geometry');
        }
        if (declared && (!row.grounded || !row.continuous || row.badWitness)) {
          unavailable(['A16'], location, 'need a valid focal contact before input and consecutive same-shot roots after input');
        }
        if (row.inputError || !row.changed) {
          unavailable(['A17'], location, row.inputError ?? 'real input did not change game state');
        } else if (!row.firstReaction || row.firstReaction.ms > LIMITS.responseMs) {
          if (!row.measured || declared && (!row.focal || row.badWitness) || row.maxResponseGap > LIMITS.maxFrameGapMs) {
            unavailable(['A17'], location, 'painted actor or responsive frame sampling unavailable around deadline');
          } else {
            checks.A17.problems.push({ ...location, firstReaction: row.firstReaction, thresholdMs: LIMITS.responseMs });
          }
        }
      }
    } finally { await game.context.close(); }
  }

  for (const check of Object.values(checks)) {
    check.status = check.problems.length ? 'FAIL' : check.unavailable.length || !cases.length ? 'NOT_RUN' : 'PASS';
  }
  if (notApplicable !== undefined) {
    checks.A16 = { status: 'NOT_APPLICABLE', reason: notApplicable, problems: [], unavailable: [] };
  }
  const failed = Object.keys(checks).filter((id) => checks[id].status === 'FAIL');
  const missing = Object.keys(checks).filter((id) => checks[id].status === 'NOT_RUN');
  const status = failed.length ? 'FAIL' : missing.length ? 'NOT_RUN' : 'PASS';
  const summary = [
    failed.length ? `Staging failed: ${failed.join(', ')}` : '',
    missing.length ? `staging evidence missing: ${missing.join(', ')}` : '',
    undeclared && GROUNDING_HELP,
    status === 'PASS' && `${notApplicable === undefined ? 'A15–A17' : 'A15 and A17'} pass on ${cases.length} staging cases`,
    notApplicable !== undefined && `A16 not applicable: ${notApplicable}`,
  ].filter(Boolean).join('; ');
  const firstId = failed[0] ?? missing[0];
  const first = firstId && (checks[firstId].problems[0] ?? checks[firstId].unavailable[0]);
  const detail = first && [firstId, first.case, first.viewport, first.reason].filter(Boolean).join(' · ');
  return { status, summary: detail ? `${summary}; ${detail}` : summary, details: { checks, cases, limits: LIMITS, declared: !undeclared,
    phone: gamePlatforms(pkg.manifest).includes('phone') ? undefined : platformSkipped('phone') } };
}
