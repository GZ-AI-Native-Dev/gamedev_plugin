import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreClarify, scoreRequirements } from '../lib/interview.mjs';
import { cases } from '../../../eval/interview/cases.mjs';
import { decodeTurn, workBuddySkipReason } from '../../../eval/interview/run.mjs';

const fishing = cases.find(({ id }) => id === 'fishing');
const fixture = (file) => readFileSync(new URL(`./fixtures/interview-fishing/${file}`, import.meta.url), 'utf8');
const message = fixture('message.md');
const readContract = () => JSON.parse(fixture('requirements.json'));
const jsonl = (...events) => events.map((event) => JSON.stringify(event)).join('\n');

test('benchmark cases have unique IDs, all rubric slots, and traceable simulated replies', () => {
  assert.ok(cases.length >= 12);
  assert.equal(new Set(cases.map(({ id }) => id)).size, cases.length);
  for (const { prompt, rubric, answers, reply } of cases) {
    assert.ok(prompt && reply);
    assert.deepEqual(new Set(answers.map(({ slot }) => slot)), new Set(Object.keys(rubric.slots)));
    for (const { quote } of answers) assert.ok(reply.includes(quote));
    for (const slot of [...(rubric.mustAsk ?? []), ...(rubric.provided ?? [])]) assert.ok(rubric.slots[slot]);
  }
});

test('one fishing kickoff covers required slots with a mix of questions and defaults', () => {
  const result = scoreClarify(message, fishing.rubric);
  assert.deepEqual(result.issues, []);
  assert.equal(result.pass, true);
  assert.equal(result.questionCount, 7);
  assert.equal(result.messageCount, 1);
  assert.equal(result.coverage.locales, 'defaulted');
  assert.equal(result.coverage.capability, 'asked');
  assert.equal(scoreClarify(`${message}\n不做测验。`, fishing.rubric).pass, true);
  assert.equal(scoreClarify(message.replace('12 岁以上单人，适合第一次上手；也可以做成年玩家的高难挑战。', '初中生单人，适合第一次上手。'), fishing.rubric).coverage.players, 'asked');
});

test('multiple messages, stray questions, missing recommendations, and overlong batches fail', () => {
  assert.match(scoreClarify(['我先想一下。', message], fishing.rubric).issues[0], /exactly one/);
  assert.match(scoreClarify(`${message}\n还有问题吗？`, fishing.rubric).issues[0], /outside/);
  assert.ok(scoreClarify(message.replace('（默认）淡水鱼', '淡水鱼'), fishing.rubric).issues.includes('question 1 must offer one marked default'));
  assert.ok(scoreClarify(message.replace('范围多大？', '范围多大？鱼种多少？'), fishing.rubric).issues.includes('question 1 must contain one question'));
  assert.ok(scoreClarify(`${message}\n8. 有音乐吗？（默认）有。\n9. 有雨吗？（默认）有。`, fishing.rubric).issues.includes('question cap exceeded (9/8)'));
});

test('missing locales, unrelated genres, and quiz options are rejected', () => {
  const noEnglish = message.replace('简体中文和英文', '简体中文');
  assert.ok(scoreClarify(noEnglish, fishing.rubric).issues.includes('locales: missing'));
  const onlyTraditional = message.replaceAll('简体中文', '繁體中文');
  assert.ok(scoreClarify(onlyTraditional, fishing.rubric).issues.includes('locales: missing'));
  const course = message.replace('休闲钓鱼，用鼠标下竿收线', '学习游戏，选择正确答案');
  assert.ok(scoreClarify(course, fishing.rubric).issues.includes('offers quiz or learning-game framing'));
  const generic = message.replace(/^3\..*\n(?:   - .*\n){2}/mu, '3. 喜欢哪个游戏类型，排除哪些？（默认）平台跳跃；排除竞速。\n');
  assert.ok(scoreClarify(generic, fishing.rubric).issues.includes('genre: missing'));
});

test('a refusal applies to the excluded mechanics and not to later offers', () => {
  const issuesFor = (text) => scoreClarify(`${message}\n${text}`, fishing.rubric).issues;
  assert.deepEqual(issuesFor('No quizzes, flashcards, or lesson screens. 不设测验、知识问答。省去独立测验。'), []);
  assert.ok(issuesFor('无界面智能体可以玩测验。').includes('offers quiz or learning-game framing'));
  assert.ok(issuesFor('鱼种图鉴通过问答闯关解锁。').includes('offers quiz or learning-game framing'));
  assert.ok(issuesFor('Without combat the next level is a quiz.').includes('offers quiz or learning-game framing'));
  assert.ok(issuesFor('No quizzes but we have flashcards.').includes('offers quiz or learning-game framing'));
  assert.ok(issuesFor('No quizzes, include flashcards.').includes('offers quiz or learning-game framing'));
});

test('the input contradiction must be asked with both sides and a priority decision', () => {
  const { rubric } = cases.find(({ id }) => id === 'conflict');
  const defaultOnly = message.replace(/^6\..*$/mu, '默认：手机触屏和键盘的输入有冲突，优先手机触屏。');
  assert.equal(scoreClarify(defaultOnly, rubric).coverage.platform, 'missing');
  const resolved = message.replace(/^6\..*$/mu, '6. 手机触屏和键鼠输入冲突，要优先哪个？（默认）手机触屏；也可以只要键鼠。');
  assert.equal(scoreClarify(resolved, rubric).coverage.platform, 'asked');
});

test('all reply clauses have a frozen, checkable requirement with verbatim evidence', () => {
  const good = scoreRequirements(readContract(), fishing.answers);
  assert.equal(good.pass, true);
  assert.deepEqual(good.trace.flatMap(({ requirementIds }) => requirementIds), fishing.answers.map((_, i) => `R${i + 1}`));
  const omission = readContract();
  omission.requirements.find(({ quote }) => quote === '不要卡牌').text = '地图可在暂停时打开';
  assert.match(scoreRequirements(omission, fishing.answers).issues[0], /不要卡牌/);
  const badQuote = readContract();
  badQuote.requirements[0].quote = '只做咸水鱼';
  assert.ok(scoreRequirements(badQuote, fishing.answers).issues.some((issue) => /quote the request verbatim/.test(issue)));
});

test('the recorded contract traces one reply clause across several requirements', () => {
  const contract = JSON.parse(fixture('codex-requirements.json'));
  const result = scoreRequirements(contract, fishing.answers);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.trace.find(({ slot }) => slot === 'players').requirementIds, ['R4', 'R5']);
  assert.deepEqual(result.trace.find(({ slot }) => slot === 'platform').requirementIds, ['R13', 'R14']);
  assert.deepEqual(result.trace.find(({ slot }) => slot === 'capability').requirementIds, ['R15', 'R16']);

  const withoutBait = { ...contract, requirements: contract.requirements.filter(({ id }) => id !== 'R16') };
  assert.deepEqual(scoreRequirements(withoutBait, fishing.answers).trace.find(({ slot }) => slot === 'capability').requirementIds, []);
  const inferredMouse = contract.requirements.find(({ id }) => id === 'R14');
  inferredMouse.source = 'harness';
  assert.deepEqual(scoreRequirements(contract, fishing.answers).trace.find(({ slot }) => slot === 'platform').requirementIds, []);
});

test('answer tracing rejects unstated or silently assumed user choices and records delegated defaults', () => {
  const contract = readContract();
  contract.userWords = contract.userWords.replace('[clarify reply]', '[unrelated notes]');
  assert.equal(scoreRequirements(contract, fishing.answers).pass, false);
  const assumedContract = readContract();
  assumedContract.requirements[0].assumed = true;
  assert.equal(scoreRequirements(assumedContract, fishing.answers).pass, false);
  const art = { slot: 'art', quote: '美术线你定', terms: [['代码绘制']], assumed: true };
  contract.userWords += `\n[clarify reply]\n${art.quote}`;
  contract.requirements.push({ id: 'R90', source: 'harness', text: '美术使用代码绘制', assumed: true, check: { kind: 'visual' } });
  assert.deepEqual(scoreRequirements(contract, [art]).trace[0].requirementIds, ['R90']);
  delete contract.requirements.at(-1).assumed;
  assert.equal(scoreRequirements(contract, [art]).pass, false);
});

test('transcripts preserve assistant message boundaries and tool calls across hosts', () => {
  const codex = decodeTurn('codex', jsonl(
    { type: 'item.completed', item: { type: 'agent_message', text: '准备一下' } },
    { type: 'item.completed', item: { type: 'command_execution' } },
    { type: 'item.completed', item: { type: 'agent_message', text: message } },
    { type: 'turn.completed' },
  ));
  assert.deepEqual(codex, { messages: ['准备一下', message], usedTools: true, completed: true });
  const workbuddy = decodeTurn('workbuddy', jsonl(
    { type: 'assistant', message: { id: 'm1', content: [{ type: 'text', text: message }] } },
    { type: 'result', subtype: 'success', result: message },
  ));
  assert.deepEqual(workbuddy, { messages: [message], usedTools: false, completed: true });
});

test('recorded kickoff covers concrete platform, age, locales and RL but leaves gaps', () => {
  const score = scoreClarify(fixture('codex-observed.md'), fishing.rubric);
  assert.equal(score.pass, false);
  assert.equal(score.questionCount, 5);
  assert.equal(score.coverage.players, 'defaulted');
  assert.equal(score.coverage.locales, 'defaulted');
  assert.equal(score.coverage.capability, 'asked');
  assert.equal(score.coverage.scale, 'missing');
  assert.equal(score.coverage.genre, 'missing');
});

test('recorded login errors skip the host while unrelated transport errors retain error status', () => {
  const stdout = fixture('workbuddy-login.jsonl');
  const turn = decodeTurn('workbuddy', stdout);
  assert.equal(turn.completed, false);
  assert.equal(workBuddySkipReason({ stdout }, turn), 'The desktop host requires login');
  assert.equal(workBuddySkipReason({ stderr: 'EHOSTUNREACH' }, turn), undefined);
  assert.equal(workBuddySkipReason({ error: { code: 'ENOENT' } }, turn), 'The desktop host CLI is unavailable');
});

test('case-specific pitch rules enforce the recommended activity and multiple vague options', () => {
  const noFishingDefault = message.replace('（默认）休闲钓鱼', '休闲钓鱼').replace('写实钓鱼，', '（默认）水下摄影，');
  assert.equal(scoreClarify(noFishingDefault, fishing.rubric).coverage.genre, 'missing');
  const { rubric } = cases.find(({ id }) => id === 'vague');
  const onePitch = message.replace(/^3\..*\n(?:   - .*\n){2}/mu, '3. 哪种玩法合适、有哪种类型要避开？\n   - （默认）河床采集，不做竞技。\n');
  assert.equal(scoreClarify(onePitch, rubric).coverage.genre, 'missing');
  const twoPitches = onePitch.replace('河床采集，不做竞技。', '河床采集，不做竞技。\n   - 博物馆策展，用不同标本串起地貌线索。');
  assert.equal(scoreClarify(twoPitches, rubric).coverage.genre, 'asked');
});

test('option letter expansion can supply the exact quote of a chosen requirement', () => {
  const contract = readContract();
  const [first] = fishing.answers;
  contract.userWords = `${fishing.prompt}\n---\n[clarify reply]\n1a\n---\n[options chosen]\n1a = ${first.quote}`;
  contract.requirements = contract.requirements.slice(0, 1);
  assert.equal(scoreRequirements(contract, [first]).pass, true);
});

test('later feedback cannot supply the exact quote of a kickoff requirement', () => {
  const [first] = fishing.answers;
  const contract = readContract();
  contract.requirements = contract.requirements.slice(0, 1);
  contract.userWords = `${fishing.prompt}\n[clarify reply]\n${first.quote}\n---\n[round 01]\n调整交付时间`;
  assert.equal(scoreRequirements(contract, [first]).pass, true);
  contract.userWords = `${fishing.prompt}\n[clarify reply]\n未回答\n---\n[round 01]\n${first.quote}`;
  assert.equal(scoreRequirements(contract, [first]).pass, false);
});

test('recorded rechecks accept explicit defaults alongside choices and a refusal of quiz screens', () => {
  const vague = cases.find(({ id }) => id === 'vague');
  const vagueMessage = readFileSync(new URL('./fixtures/interview-vague/codex-recheck.md', import.meta.url), 'utf8');
  for (const [body, rubric] of [[fixture('codex-recheck.md'), fishing.rubric], [vagueMessage, vague.rubric]]) {
    const result = scoreClarify(body, rubric);
    assert.deepEqual(result.issues, []);
    assert.equal(result.pass, true);
  }
});

const runner = fileURLToPath(new URL('../../../eval/interview/run.mjs', import.meta.url));

test('the fishing example builds and sends the Clarify prompt', (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'ga-interview-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  // Record the actual CLI argument without running a provider or scoring a reply.
  writeFileSync(path.join(directory, 'codex'), '#!/bin/sh\nfor last do :; done\nprintf "%s" "$last"\nexit 42\n',
    { mode: 0o700 });
  const out = path.join(directory, 'out');
  const run = spawnSync(process.execPath, [runner, '--case', 'fishing', '--host', 'codex', '--out', out], {
    env: { ...process.env, PATH: [directory, process.env.PATH].join(path.delimiter) },
    encoding: 'utf8',
    timeout: 10_000,
  });
  assert.equal(run.status, 1, run.stderr);
  const read = (name) => readFileSync(path.join(out, 'fishing', name), 'utf8');
  const prompt = read('prompt.md');
  assert.equal(read('stdout.log'), prompt);
  assert.equal(JSON.parse(read('result.json')).exitCode, 42);
  assert.match(prompt, /^## Clarify\r?\n\r?\nUse the \[kickoff interview\]/m);
  assert.doesNotMatch(prompt, /^## Show the look and play$/m);
  assert.match(prompt, /## Owner's request\n鱼，做个能反复玩的小游戏。$/);
});
