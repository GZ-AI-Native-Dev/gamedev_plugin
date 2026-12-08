import { copyFile, cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildDialogueRules } from '../../../../skills/ga-narrative/tools/compile-dialogue.mjs';

const root = path.resolve(import.meta.dirname, '../../../../..');
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));

export async function setupBakery() {
  const scratch = path.join(root, '.ga-tmp');
  await mkdir(scratch, { recursive: true });
  const dir = await mkdtemp(path.join(scratch, 'dialogue-bakery-'));
  await copyFile(path.join(import.meta.dirname, 'ga.json'), path.join(dir, 'ga.json'));
  await cp(path.join(import.meta.dirname, 'game'), path.join(dir, 'game'), { recursive: true });
  await copyFile(path.join(root, 'harness/kits/engine-templates/scene/game/ga-kernel.js'), path.join(dir, 'game/ga-kernel.js'));
  const kit = await readJson(path.join(root, 'harness/skills/ga-narrative/line-sets/room-management.json'));
  const aliases = {
    'dialogue.line.ben_oven': kit.exchange.opening[0].line,
    'dialogue.line.nell_flour': kit.exchange.opening[1].line,
    'dialogue.line.nell_dough': kit.exchange.replies.workDone.line,
    'dialogue.line.ben_bowl': kit.exchange.replies.wrongStation.line,
    'dialogue.line.mia_success': kit.barks.warm.success,
    'dialogue.line.mia_missed': kit.barks.warm.failure,
  };
  for (const lang of ['en', 'zh-CN']) {
    const file = path.join(dir, 'game/i18n', `${lang}.json`);
    const local = await readJson(file);
    const entries = [
      ...Object.entries(aliases),
      ...Object.entries(kit.cast).map(([id, actor]) => [`actor.${id}`, actor.name]),
    ];
    for (const [key, source] of entries) {
      const translation = kit.locales[lang][source];
      if (Object.hasOwn(local, key) || typeof translation !== 'string' || !translation.trim()) {
        throw new Error(`Dialogue line set could not supply ${lang} ${key} from ${source}`);
      }
      local[key] = translation;
    }
    await writeFile(file, JSON.stringify(local, null, 2) + '\n');
  }
  await buildDialogueRules(dir);
  return dir;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  console.log(await setupBakery());
}
