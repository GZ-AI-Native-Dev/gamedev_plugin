import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix as path } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { packNpm } from '../../../scripts/pack-npm.mjs';
import { readSite } from '../../../scripts/sync-readme-links.mjs';

const root = new URL('../../../', import.meta.url);
const markdown = /\.(?:md|mdx|markdown)$/iu;
const readmes = new Set(['README.md', 'README_zh.md']);
const readSource = (file) => readFileSync(join(fileURLToPath(root), file), 'utf8');
const legacyGitHub = 'https://github.com/warren618/game-anything';
const sourceGitHub = readSite(JSON.parse(readSource('site.json'))).github;

function readmeSourceTarget(raw, github) {
  for (const origin of [github, legacyGitHub].filter(Boolean)) {
    const rawOrigin = origin.replace('https://github.com/', 'https://raw.githubusercontent.com/');
    for (const base of [`${origin}/blob`, `${origin}/tree`, `${origin}/raw`, rawOrigin]) {
      const prefix = `${base}/HEAD/`;
      if (raw.startsWith(prefix)) return raw.slice(prefix.length);
    }
    const workflow = `${origin}/actions/workflows/`;
    if (raw.startsWith(workflow)) {
      return '.github/workflows/' + raw.slice(workflow.length).replace(/\/badge\.svg$/u, '');
    }
  }
  return raw;
}

function prose(text) {
  let fence;
  return text.split(/\r?\n/u).map((line) => {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(line);
    if (marker && !fence) {
      fence = marker[1];
      return '';
    }
    if (!fence) return line;
    if (marker && marker[1].startsWith(fence) && !marker[2].trim()) fence = undefined;
    return '';
  });
}

function anchors(lines) {
  const ids = new Set();
  for (const [index, line] of lines.entries()) {
    for (const match of line.matchAll(/<(?:a|h[1-6])\b[^>]*\b(?:id|name)=["']([^"']+)["']/gu)) ids.add(match[1]);
    const heading = /^ {0,3}#{1,6}\s+(.+?)\s*#*$/u.exec(line)?.[1]
      ?? (/^ {0,3}(?:=+|-+)\s*$/u.test(lines[index + 1] ?? '') ? line.trim() : '');
    if (!heading) continue;
    const slug = heading.replace(/\[([^\]]+)\]\([^)]*\)/gu, '$1')
      .replace(/<[^>]*>/gu, '').replace(/&amp;/gu, '&').toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N} _-]/gu, '').replaceAll(' ', '-');
    let id = slug;
    for (let suffix = 1; ids.has(id); suffix++) id = slug + '-' + suffix;
    ids.add(id);
  }
  return ids;
}

function checkLinks(files, docs, { read = readSource, published = false, github = sourceGitHub } = {}) {
  const available = new Set(files);
  for (const file of files) {
    for (let dir = path.dirname(file); !available.has(dir); dir = path.dirname(dir)) available.add(dir);
  }
  const pages = new Map(docs.map((file) => [file, prose(read(file))]));
  const ids = new Map();
  const problems = [];
  let checked = 0;
  for (const [file, lines] of pages) {
    for (const [index, line] of lines.entries()) {
      const destinations = [
        ...[...line.matchAll(/\]\(\s*(?:<([^>]+)>|([^\s)]+))/gu)].map((m) => m[1] ?? m[2]),
        ...[...line.matchAll(/^\s*\[[^\]]+\]:\s*(?:<([^>]+)>|(\S+))/gu)].map((m) => m[1] ?? m[2]),
        ...[...line.matchAll(/<(?:a|img)\b[^>]*\b(?:href|src)=["']([^"']+)["']/gu)].map((m) => m[1]),
      ];
      for (const raw of destinations) {
        const destination = readmes.has(file) && !published ? readmeSourceTarget(raw, github) : raw;
        if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/iu.test(destination)) continue;
        checked++;
        const link = new URL(destination, new URL(encodeURI(file), 'https://package.invalid/'));
        const target = decodeURIComponent(link.pathname.slice(1)).replace(/\/$/u, '') || '.';
        const fragment = decodeURIComponent(link.hash.slice(1));
        const location = `${file}:${index + 1} → ${raw}`;
        if (published && readmes.has(file) && !raw.startsWith('#')) {
          problems.push(location + ' (README file links need an absolute URL in the published package)');
        } else if (!available.has(target)) problems.push(location + ' (missing path)');
        else if (fragment && markdown.test(target) && !/^L\d+(?:-L\d+)?$/u.test(fragment)) {
          if (!ids.has(target)) ids.set(target, anchors(pages.get(target) ?? prose(read(target))));
          if (!ids.get(target).has(fragment)) problems.push(location + ' (missing heading)');
        }
      }
    }
  }
  return { checked, problems };
}

async function openArchive(t, options) {
  const destination = mkdtempSync(join(tmpdir(), 'ga-package-links-'));
  t.after(() => rmSync(destination, { recursive: true, force: true }));
  const archive = options?.release ? await packNpm({ destination, ...options })
    : JSON.parse(execFileSync('npm', ['run', '--silent', 'pack:archive', '--', '--json',
      '--pack-destination', destination], { cwd: root, encoding: 'utf8' }));
  const [{ filename, files }] = archive;
  execFileSync('tar', ['-xzf', join(destination, filename), '-C', destination]);
  const read = (file) => readFileSync(join(destination, 'package', file), 'utf8');
  const paths = files.map(({ path: file }) => file);
  const docs = paths.filter((file) => markdown.test(file));
  for (const file of [...readmes, 'harness/README.md']) assert.ok(docs.includes(file), `pack must include ${file}`);
  return { paths, docs, read };
}

const trackedFiles = () => execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })
  .split('\0').filter(Boolean);

test('npm run pack:archive ships both READMEs with valid local links', async (t) => {
  const { paths, docs, read } = await openArchive(t);
  const packed = checkLinks(paths, docs.filter((file) => !readmes.has(file)), { read });
  // With site.json repo set, README links point into the repository, so they must name tracked files.
  const front = checkLinks(sourceGitHub ? trackedFiles() : paths, [...readmes], {
    read: (file) => readmes.has(file) ? read(file) : readSource(file),
  });
  t.diagnostic(`Checked ${packed.checked + front.checked} local links in ${docs.length} packed Markdown files`);
  assert.equal([...packed.problems, ...front.problems].join('\n'), '');
  for (const file of readmes) {
    const source = read(file);
    for (const [, label] of source.matchAll(/\]\[(ci-workflow|gamehub|play-[\w-]+)\]/gu)) {
      assert.ok(source.includes(`\n[${label}]: `), `${file}: missing definition for ${label}`);
    }
  }

  await t.test('a planted link to a nonexistent file fails the packed check', () => {
    const file = 'harness/README.md';
    const source = read(file).trimEnd();
    const missing = './package-links-nonexistent.md';
    const mutated = `${source}\n[Planted broken link](${missing})\n`;
    const { problems } = checkLinks(paths, [file], {
      read: (target) => target === file ? mutated : read(target),
    });
    assert.deepEqual(problems, [`${file}:${source.split(/\r?\n/u).length + 1} → ${missing} (missing path)`]);
  });
});

test('packed Markdown uses valid relative links and README file links use absolute URLs', async (t) => {
  const siteConfig = { hubBaseUrl: '', repo: 'example/game-anything' };
  const { paths, docs, read } = await openArchive(t, { release: true, siteConfig });
  const { checked, problems } = checkLinks(paths, docs, { read, published: true });
  t.diagnostic(`Checked ${checked} local links in ${docs.length} packed release Markdown files`);
  assert.equal(problems.join('\n'), '');

  const repoLinks = checkLinks(trackedFiles(), [...readmes], {
    github: readSite(siteConfig).github,
    read: (file) => readmes.has(file) ? read(file) : readSource(file),
  });
  t.diagnostic(`Checked ${repoLinks.checked} local and repository links in the staged READMEs`);
  assert.equal(repoLinks.problems.join('\n'), '');
});

test('public guide links and README source URLs resolve to tracked files', (t) => {
  const files = trackedFiles();
  const docs = files.filter((file) => markdown.test(file)
    && /^(?:README(?:_zh)?\.md$|harness\/README\.md$|guide\/|harness\/skills\/|harness\/kits\/schemas\/)/u.test(file));
  const { checked, problems } = checkLinks(files, docs);
  t.diagnostic(`Checked ${checked} source links in ${docs.length} tracked Markdown files`);
  assert.equal(problems.join('\n'), '');
});
