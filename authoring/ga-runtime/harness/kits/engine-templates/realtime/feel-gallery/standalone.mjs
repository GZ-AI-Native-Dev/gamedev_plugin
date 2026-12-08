import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const destination = process.argv[2];
if (!destination) throw new Error('Usage: node standalone.mjs <new-directory>');
const root = resolve(destination);
const game = join(root, 'game');
const own = new URL('./', import.meta.url);
const shared = new URL('../game/', own);
const copy = (dir, file, target) => cpSync(new URL(file, dir), join(target, file), { recursive: true });

mkdirSync(root);
mkdirSync(game);
copy(own, 'ga.json', root);
copy(own, 'agents', root);
for (const file of ['ga-kernel.js', 'clock.js', 'action-feel.js', 'i18n.js']) copy(shared, file, game);
for (const file of ['rules.js', 'draw.js', 'workshop.js', 'workshop.css', 'i18n']) copy(own, file, game);
const html = readFileSync(new URL('index.html', own), 'utf8')
  .replaceAll('src="../game/', 'src="')
  .replace(' data-locale-dir="../feel-gallery/i18n/"', '')
  .replace('<body>', '<body data-standalone>');
writeFileSync(join(game, 'index.html'), html);
console.log(root);
