import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { materializeTemplate } from '../../kits/genre-templates/build.mjs';

const locales = ['en', 'zh-CN'];
const reactions = ['success', 'failure', 'waiting', 'danger'];
const kits = ['room-management', 'card-roguelite', 'builder-sandbox'];
const read = (path) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');
const loadKit = (family) => JSON.parse(read(`harness/skills/ga-narrative/line-sets/${family}.json`));

for (const family of kits) {
  test(`${family} dialogue can merge into the template locales`, () => {
    const kit = loadKit(family);
    const theme = JSON.parse(read(`harness/kits/genre-templates/${family}/theme.json`));
    const sharedCopy = JSON.parse(read('harness/kits/genre-templates/_shared/copy.json'));
    assert.equal(kit.template, family);
    assert.equal(kit.theme, theme.id);

    const nameKeys = Object.values(kit.cast).map((person) => person.name);
    assert.equal(new Set(Object.values(kit.cast).map((person) => person.actor)).size, nameKeys.length);
    for (const person of Object.values(kit.cast)) {
      for (const field of ['role', 'prop', 'want']) assert(person[field]?.trim(), field);
      for (const lang of locales) assert(person.tic[lang]?.trim(), lang);
    }

    const speechKeys = [];
    assert.deepEqual(Object.keys(kit.barks).sort(), ['brisk', 'dry', 'warm']);
    for (const { speaker, ...lines } of Object.values(kit.barks)) {
      assert(Object.hasOwn(kit.cast, speaker));
      assert.deepEqual(Object.keys(lines).sort(), [...reactions].sort());
      speechKeys.push(...Object.values(lines));
    }
    const [call, answer] = kit.exchange.opening;
    assert.equal(kit.exchange.opening.length, 2);
    assert.equal(call.speaker, answer.to);
    assert.equal(call.to, answer.speaker);
    for (const { speaker, to, line } of [...kit.exchange.opening, ...Object.values(kit.exchange.replies)]) {
      assert(Object.hasOwn(kit.cast, speaker));
      assert(Object.hasOwn(kit.cast, to));
      assert.notEqual(speaker, to);
      speechKeys.push(line);
    }

    const referenced = new Set([...nameKeys, ...speechKeys, ...Object.values(kit.hud)]);
    const placeholders = (copy) => [...copy.matchAll(/\{\s*(\w+)\s*\}/g)].map((match) => match[1]).sort();
    for (const lang of locales) {
      const table = kit.locales[lang];
      assert.deepEqual(new Set(Object.keys(table)), referenced);
      for (const [id, line] of Object.entries(table)) {
        assert(typeof line === 'string' && line.trim(), id);
        assert(!Object.hasOwn(sharedCopy[lang], id) && !Object.hasOwn(theme.locales[lang], id), id);
        assert.equal(/\p{Script=Han}/u.test(line), lang === 'zh-CN', id);
        assert.deepEqual(placeholders(line), placeholders(kit.locales.en[id]), id);
      }
      for (const id of speechKeys) {
        assert(!/[\r\n{}]/u.test(table[id]), id);
        assert([...table[id]].length <= (lang === 'en' ? 40 : 16), id);
      }
      assert.equal(new Set(nameKeys.map((id) => table[id])).size, nameKeys.length);
    }
  });
}

function rulesReplay(t, family) {
  const kit = loadKit(family);
  const work = mkdtempSync(path.join(tmpdir(), 'ga-dialogue-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const game = path.join(materializeTemplate(family, path.join(work, family)), 'game');
  const context = { window: {} };
  for (const file of ['ga-kernel.js', 'rules.js']) {
    const filename = path.join(game, file);
    runInNewContext(readFileSync(filename, 'utf8'), context, { filename });
  }
  const { GAKernel, GAME_RULES } = context.window;
  const { api } = GAKernel(GAME_RULES);
  const notices = new Set(['opening']);
  function play(...moves) {
    api.reset(1);
    for (const move of moves) {
      assert(api.step(move), `${family}: ${move}`);
      const { notice, events } = api.state();
      assert.equal(events.length, 1);
      assert.equal(events[0], notice);
      notices.add(notice);
    }
    return api.state();
  }
  function checkHud() {
    for (const notice of Object.keys(kit.hud)) assert(notices.has(notice), notice);
  }
  return { kit, play, checkHud };
}

test('bakery branches preserve the ticket on rework and advance it on a completed order', (t) => {
  const { kit, play, checkHud } = rulesReplay(t, 'room-management');
  const start = play();
  const correct = play('station-0');
  const shortcut = play('station-1');
  assert.equal(correct.notice, 'workDone');
  assert.equal(shortcut.notice, 'wrongStation');
  assert(kit.exchange.replies[correct.notice] && kit.exchange.replies[shortcut.notice]);
  assert.equal(correct.part, 1);
  assert.equal(shortcut.part, 0);
  assert.equal(shortcut.guest, start.guest);
  assert(shortcut.time < correct.time);
  const served = play('station-0', 'station-1');
  assert.equal(served.notice, 'ticketDone');
  assert.equal(served.guest, start.guest + 1);
  assert.equal(play(...Array(6).fill('wait')).notice, 'roundLate');
  checkHud();
});

test('trail branches distinguish the gust counter from a hit and cover the route outcomes', (t) => {
  const { kit, play, checkHud } = rulesReplay(t, 'card-roguelite');
  const correct = play('card-0');
  const shortcut = play('card-1');
  assert.equal(correct.notice, 'countered');
  assert.equal(shortcut.notice, 'hit');
  assert(kit.exchange.replies[correct.notice] && kit.exchange.replies[shortcut.notice]);
  assert(shortcut.hp < correct.hp);
  assert(correct.enemy < shortcut.enemy);
  assert.equal(play('card-0', 'card-1', 'card-3').notice, 'fightWon');
  assert.equal(play('card-1', 'wait').notice, 'fightLost');
  assert.equal(play('card-1', 'wait', 'wait', 'route-0').notice, 'pathTaken');
  checkHud();
});

test('park replies follow the second placement and the banner follows the actual test', (t) => {
  const { kit, play, checkHud } = rulesReplay(t, 'builder-sandbox');
  const first = 'place-1-0';
  const heavy = 'place-1-1';
  const correct = play(first, heavy);
  const shortcut = play(first, first);
  assert.equal(correct.notice, 'placed');
  assert.equal(shortcut.notice, 'weakPlaced');
  assert(kit.exchange.replies[correct.notice] && kit.exchange.replies[shortcut.notice]);
  assert.equal(shortcut.weak, correct.weak + 1);
  assert.equal(play(first, heavy, first, first, 'test').notice, 'networkLive');
  assert.equal(play(first, first, first, first, 'test').notice, 'tooWeak');
  assert.equal(play(first, 'test').notice, 'notConnected');
  const overBudget = play(heavy, heavy, heavy, heavy, 'test');
  assert.equal(overBudget.notice, 'overBudget');
  assert(overBudget.lastGrade.cost > overBudget.budget);
  assert.equal(play(first, ...Array(9).fill('wait')).notice, 'crewMovedOn');
  checkHud();
});
