// text-audit.mjs - proposed narrative text checks for a Game-Anything game (headless the verification browser).
// Usage, from the repository root so `playwright` resolves:
//   node harness/skills/ga-narrative/probe/text-audit.mjs games/<id> [--steps 60] [--json out.json]
// T1 reading budget per text block, T2 required text on screen per state, T3 auto-dismissing text
// visible long enough, T4 Chinese punctuation lint. See references/checklist.md.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const dir = path.resolve(args.find((a) => !a.startsWith('--') && !/^\d+$/.test(a)) || '.');
const STEPS = Number(opt('--steps', 60));
const manifest = JSON.parse(readFileSync(path.join(dir, 'ga.json'), 'utf8'));

// Budgets from references/writing-for-games.md
const B = { blockZh: 60, blockEnWords: 40, screenZh: 200, screenEnWords: 120, zhCps: 6, enWps: 3.3, minShowS: 1.5 };

const server = createServer(async (req, res) => {
  try {
    let p = path.normalize(path.join(dir, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    if (!p.startsWith(dir)) return res.writeHead(403).end();
    if ((await stat(p)).isDirectory()) p = path.join(p, 'index.html');
    res.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }[path.extname(p)] || 'application/octet-stream' }).end(await readFile(p));
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: manifest.viewport || { width: 1280, height: 720 } });
await page.goto(`http://127.0.0.1:${server.address().port}/${manifest.entry}?seed=1`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__GA__ && window.__GA__.version === 1, null, { timeout: 8000 });

// Collect visible text blocks (elements with their own text), plus auto-hiding animations on them.
const snapshot = () => page.evaluate(() => {
  const blocks = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
  for (let el = walker.currentNode; el; el = walker.nextNode()) {
    if (['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName)) continue;
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
    if (!own) continue;
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0 || r.width * r.height === 0 || el.closest('[hidden]')) continue;
    const isControl = !!el.closest('button, [role=button], [data-ga-action], label, select, option');
    const text = el.innerText.trim();
    const anims = el.getAnimations ? el.getAnimations().map((a) => {
      const t = a.effect && a.effect.getTiming ? a.effect.getTiming() : {};
      const kf = a.effect && a.effect.getKeyframes ? a.effect.getKeyframes() : [];
      const last = kf[kf.length - 1] || {};
      return { name: a.animationName || '', delay: t.delay || 0, duration: typeof t.duration === 'number' ? t.duration : 0,
        hides: String(last.opacity) === '0' || last.visibility === 'hidden' };
    }) : [];
    blocks.push({ text, isControl, anims });
  }
  return blocks;
});
const han = (s) => (s.match(/[㐀-鿿]/g) || []).length;
const words = (s) => (s.replace(/[㐀-鿿]/g, ' ').match(/[A-Za-z0-9][A-Za-z0-9'’-]*/g) || []).length;
const isZh = (s) => han(s) > words(s);

const seen = new Map(), screens = [], timed = [];
for (let i = 0; i <= STEPS; i++) {
  const blocks = await snapshot();
  let zh = 0, en = 0;
  for (const b of blocks) {
    if (b.isControl) continue;
    zh += han(b.text); en += words(b.text);
    if (!seen.has(b.text)) seen.set(b.text, b);
    for (const a of b.anims.filter((x) => x.hides)) {
      const need = Math.max(B.minShowS, isZh(b.text) ? han(b.text) / B.zhCps : words(b.text) / B.enWps);
      timed.push({ text: b.text.slice(0, 40), shownS: +((a.delay) / 1000).toFixed(2), needS: +need.toFixed(1), ok: a.delay / 1000 >= need });
    }
  }
  screens.push({ step: i, zh, en });
  const st = await page.evaluate(() => ({ s: __GA__.status(), a: __GA__.legalActions() }));
  if (st.s !== 'playing') break;
  const nonIdle = st.a.filter((x) => !x.idle);
  const act = (i % 4 === 3 || !nonIdle.length) ? st.a.find((x) => x.idle) : nonIdle[(i * 5) % nonIdle.length];
  await page.evaluate((id) => __GA__.step(id), act.id);
  await page.waitForTimeout(120);
}

// T4 Chinese punctuation lint over every unique string
const LINT = [
  ['half-width punctuation next to Han', /[㐀-鿿][,.!?;:](?!\d)|[,!?;:][㐀-鿿]/],
  ['stacked marks', /[！？!?]{2,}/],
  ['Latin ellipsis or single … in Chinese', /[㐀-鿿](\.{3}|…(?!…))/],
  ['full-width digits', /[０-９]/],
  ['single em dash in Chinese', /[㐀-鿿]—(?!—)/],
  ['no space between Han and Latin/digit (house style, warning)', /[㐀-鿿][A-Za-z0-9]|[A-Za-z0-9][㐀-鿿]/],
];
const lint = [];
for (const text of seen.keys()) for (const [name, re] of LINT) if (re.test(text)) lint.push({ rule: name, text: text.slice(0, 60) });

const blocks = [...seen.values()].filter((b) => !b.isControl);
const over = blocks.filter((b) => (isZh(b.text) ? han(b.text) > B.blockZh : words(b.text) > B.blockEnWords)).map((b) => ({ len: isZh(b.text) ? `${han(b.text)} Han` : `${words(b.text)} words`, text: b.text.slice(0, 60) }));
const maxScreen = screens.reduce((m, s) => (s.zh + s.en > m.zh + m.en ? s : m), { zh: 0, en: 0 });
const result = {
  game: manifest.id, steps: screens.length - 1, uniqueTextBlocks: blocks.length,
  T1_blockBudget: { status: over.length ? 'FAIL' : 'PASS', limit: `${B.blockZh} Han / ${B.blockEnWords} words`, over },
  T2_screenBudget: { status: maxScreen.zh > B.screenZh || maxScreen.en > B.screenEnWords ? 'WARN' : 'PASS', max: maxScreen,
    note: 'all visible non-control text on one screen; includes HUD labels and logs' },
  T3_autoDismiss: { status: timed.some((t) => !t.ok) ? 'FAIL' : timed.length ? 'PASS' : 'NOT_RUN', samples: [...new Map(timed.map((t) => [t.text, t])).values()].filter((t) => !t.ok).slice(0, 10), checked: timed.length },
  T4_zhLint: { status: lint.some((l) => !l.rule.includes('warning')) ? 'FAIL' : lint.length ? 'WARN' : 'PASS', findings: lint.slice(0, 40), total: lint.length },
};
const out = JSON.stringify(result, null, 2);
console.log(out);
if (opt('--json')) writeFileSync(opt('--json'), out);
await browser.close();
server.close();
