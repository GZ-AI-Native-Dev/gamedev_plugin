import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test, { beforeEach } from 'node:test';
import { openPolicy } from '../lib/arena.mjs';
import { askImages, describeImageHost, IMAGE_HOSTS } from '../lib/review-host.mjs';

const schema = { type: 'object', required: ['about', 'count'], properties: { about: { type: 'string' }, count: { type: 'integer' } } };
const images = [{ name: 'opening.png', bytes: Buffer.from('a') }, { name: 'after action.png', bytes: Buffer.from('bb') }];

function withEnv(t, key, value) {
  const before = process.env[key];
  if (value === undefined) delete process.env[key]; else process.env[key] = value;
  t.after(() => { if (before === undefined) delete process.env[key]; else process.env[key] = before; });
}

beforeEach((t) => withEnv(t, 'GA_HOST_ADAPTER', undefined));

test('any agent CLI can answer through GA_REVIEW_COMMAND with the same folder contract', async (t) => {
  // The command sees prompt.md, schema.json and images/ and writes response.json.
  withEnv(t, 'GA_REVIEW_COMMAND', `node -e "const fs=require('fs');const d=process.env.GA_REVIEW_DIR;const imgs=fs.readdirSync(d+'/images');const p=fs.readFileSync(process.env.GA_REVIEW_PROMPT,'utf8');fs.writeFileSync(process.env.GA_REVIEW_OUT,JSON.stringify({about:p.includes('Which game')?'ok':'no',count:imgs.length,model:process.env.GA_REVIEW_MODEL}))"`);
  const { answer, model } = await askImages({ host: 'command', model: 'local-vision', images, prompt: 'Which game is this?', schema });
  assert.deepEqual([answer.about, answer.count, answer.model, model], ['ok', 2, 'local-vision', 'local-vision']);
});

test('a host answer missing a required field is rejected, not guessed', async (t) => {
  withEnv(t, 'GA_REVIEW_COMMAND', `node -e "require('fs').writeFileSync(process.env.GA_REVIEW_OUT,JSON.stringify({about:'x'}))"`);
  await assert.rejects(askImages({ host: 'command', images, prompt: 'q', schema }), /missing "count"/);
});

test('a failing command and an unconfigured or unknown host are reported plainly', async (t) => {
  withEnv(t, 'GA_REVIEW_COMMAND', 'exit 3');
  await assert.rejects(askImages({ host: 'command', images, prompt: 'q', schema }), /GA_REVIEW_COMMAND failed/);
  delete process.env.GA_REVIEW_COMMAND;
  assert.deepEqual(describeImageHost('command'), { ok: false, why: 'set GA_HOST_ADAPTER or GA_REVIEW_COMMAND' });
  assert.match(describeImageHost('gemini').why, /unknown review host/);
  assert.deepEqual(IMAGE_HOSTS, ['codex', 'claude', 'command']);
});

test('one command adapter serves an arena policy and an isolated image review', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ga-review-adapter-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = path.join(root, 'host.json');
  const script = path.join(root, 'host.mjs');
  const reviewPath = path.join(root, 'review-path.txt');
  await writeFile(config, JSON.stringify({
    version: 1,
    command: [process.execPath, script],
    inherit: ['GA_TEST_REVIEW_PATH'],
  }));
  await writeFile(script, `
    import assert from 'node:assert/strict';
    import { readFileSync, writeFileSync } from 'node:fs';
    const input = readFileSync(0, 'utf8');
    const reply = (value) => console.log(JSON.stringify(value));
    switch (process.env.GA_HOST_OPERATION) {
      case 'policy':
        assert.ok(input.includes('"legal":[{"id":"depart"}]'));
        reply('depart');
        break;
      case 'review':
        assert.equal(readFileSync('images/01-opening.png', 'utf8'), 'fixture image');
        assert.ok(input.includes('schema.json'));
        writeFileSync(process.env.GA_TEST_REVIEW_PATH, process.cwd());
        reply({ legible: true });
        break;
      default:
        throw new Error('Unexpected adapter operation');
    }
  `);
  process.env.GA_HOST_ADAPTER = config;
  withEnv(t, 'GA_TEST_REVIEW_PATH', reviewPath);

  const policy = await openPolicy('command', { dir: root, env: { manifest: {} }, modelTimeout: 5000 });
  assert.equal(await policy.act({ observation: {}, legal: [{ id: 'depart' }] }), 'depart');
  const review = {
    host: 'command', prompt: 'Inspect the opening.', timeout: 5000,
    images: [{ name: 'opening.png', bytes: Buffer.from('fixture image') }],
    schema: { required: ['legible'] },
  };
  assert.deepEqual((await askImages(review)).answer, { legible: true });
  const reviewDir = await readFile(reviewPath, 'utf8');
  await assert.rejects(readFile(path.join(reviewDir, 'prompt.md')), { code: 'ENOENT' });
  await writeFile(config, JSON.stringify({ version: 1, command: 'invalid string' }));
  await assert.rejects(askImages(review), /command argv array/);
});
