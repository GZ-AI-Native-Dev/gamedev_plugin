// Stardew Valley 1.6 + SMAPI + Content Patcher: a content pack folder for Mods/.
import { pascal } from './minecraft-java.mjs';

/** Content Patcher reads JSON with comments and trailing commas. */
export function parseJsonc(raw) {
  const text = String(raw ?? '');
  let out = '';
  for (let i = 0, quote = false; i < text.length; i++) {
    const c = text[i];
    if (quote) { out += c; if (c === '\\') out += text[++i] ?? ''; else if (c === '"') quote = false; continue; }
    if (c === '"') { quote = true; out += c; continue; }
    if (c === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; out += '\n'; continue; }
    if (c === '/' && text[i + 1] === '*') { i = text.indexOf('*/', i + 2); if (i < 0) break; i++; continue; }
    out += c;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

const json = (value) => JSON.stringify(value, null, 2) + '\n';

export function files({ plan, content }) {
  const root = `[CP] GameAnything ${pascal(plan.templateId)}`;
  return { files: new Map([[`${root}/manifest.json`, json(content.manifest)], [`${root}/content.json`, json(content.content)]]), root };
}

export function check(files, plan, rootArg, { ignore = new Set() } = {}) {
  const root = rootArg ?? `[CP] GameAnything ${pascal(plan.templateId)}`;
  const problems = [];
  let manifest;
  let pack;
  try {
    manifest = parseJsonc(files.get(`${root}/manifest.json`));
    pack = parseJsonc(files.get(`${root}/content.json`));
  } catch (error) {
    return [`manifest.json or content.json is missing or not JSON: ${error.message}`];
  }
  for (const key of ['Name', 'Author', 'Version', 'UniqueID']) if (!manifest[key]) problems.push(`manifest.json needs ${key}`);
  if (manifest.ContentPackFor?.UniqueID !== 'Pathoschild.ContentPatcher') problems.push('manifest.json must be a Content Patcher pack');
  if (!/^\d+\.\d+\.\d+$/.test(pack.Format ?? '')) problems.push('content.json needs Format');
  const quests = {};
  for (const [i, change] of (pack.Changes ?? []).entries()) {
    if (!change.Action) problems.push(`Changes[${i}] has no Action`);
    if (change.Target === 'Data/Quests') Object.assign(quests, change.Entries);
  }
  const ids = new Set(Object.keys(quests));
  for (const [id, raw] of Object.entries(quests).filter(([key]) => key.startsWith('GameAnything.'))) {
    const fields = raw.split('/');
    if (fields.length !== 10) { problems.push(`quest ${id} has ${fields.length} fields, not 10`); continue; }
    const [type, , , , requirement, next, money] = fields;
    if (type !== 'ItemDelivery') problems.push(`quest ${id} is not ItemDelivery`);
    if (!/^[A-Z][a-zA-Z]+ \d+ \d+$/.test(requirement)) problems.push(`quest ${id} requirement "${requirement}" is not "<NPC> <item> <count>"`);
    if (next !== '-1' && !ids.has(next)) problems.push(`quest ${id} chains to missing quest ${next}`);
    if (!/^\d+$/.test(money)) problems.push(`quest ${id} reward is not a number`);
  }
  const mail = (pack.Changes ?? []).find((change) => change.Target === 'Data/mail' && Object.keys(change.Entries ?? {}).some((key) => key.startsWith('GameAnything.')));
  const first = Object.entries(mail?.Entries ?? {}).find(([key]) => key.startsWith('GameAnything.'))?.[1] ?? '';
  const quest = /%item quest (\S+) true %%/.exec(first)?.[1];
  if (!quest || !ids.has(quest)) problems.push('the start letter must hand out the first quest');
  if (Object.keys(quests).length && !Object.values(quests).some((raw) => raw.split('/')[5] === '-1')) problems.push('the quest chain never ends');
  return problems;
}

export function installSteps(plan, folder) {
  const zh = plan.locale === 'zh-CN';
  return {
    where: zh
      ? [`把压缩包里的 \`${folder}\` 文件夹放进游戏目录下的 \`Mods\` 文件夹（安装 SMAPI 后会出现）。`]
      : [`Put the \`${folder}\` folder from the ZIP into the \`Mods\` folder in the game directory (SMAPI creates it).`],
    start: zh
      ? ['用 SMAPI 启动游戏，读取任意存档或开新档。第二天早上信箱里会有一封西班牙语的信。']
      : ['Start the game through SMAPI and load any save or start a new one. Next morning there is a Spanish letter in your mailbox.'],
    reset: zh
      ? ['重来：在任务日志里放弃当前订单不会重发；想从头玩，用一个新存档。', `移除：删除 \`Mods\` 里的 \`${folder}\`。`]
      : ['Start over: use a new save; abandoning an order does not resend it.', `Remove: delete \`${folder}\` from \`Mods\`.`],
  };
}

const version = (v) => String(v ?? '0.0.0').split('.').map(Number);
const atLeast = (a, b) => { const [x, y] = [version(a), version(b)]; for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0); return true; };

/**
 * Remix. A pack already on our Format gets the challenge's changes appended to its content.json.
 * An older pack is left byte-for-byte alone (raising Format changes how its own patches are read);
 * the challenge then ships beside it as a second pack that depends on it.
 */
export function merge({ base, ours, baseName }) {
  const manifest = parseJsonc(base.get('manifest.json'));
  const pack = parseJsonc(base.get('content.json'));
  const mine = parseJsonc(ours.files.get(`${ours.root}/content.json`));
  const root = `[CP] ${baseName} + GameAnything`;
  const files = new Map();
  if (!atLeast(pack.Format, mine.Format)) {
    for (const [name, body] of base) files.set(`${root}/[CP] ${baseName}/${name}`, body);
    const ourManifest = JSON.parse(String(ours.files.get(`${ours.root}/manifest.json`)));
    const companion = `${root}/${ours.root}`;
    files.set(`${companion}/manifest.json`, json({ ...ourManifest, Dependencies: [...(ourManifest.Dependencies ?? []), { UniqueID: manifest.UniqueID, IsRequired: true }] }));
    files.set(`${companion}/content.json`, ours.files.get(`${ours.root}/content.json`));
    return { files, root, checkRoot: companion };
  }
  for (const [name, body] of base) if (!['manifest.json', 'content.json'].includes(name)) files.set(`${root}/${name}`, body);
  files.set(`${root}/manifest.json`, json({ ...manifest, Name: `${manifest.Name} + Game-Anything`, UniqueID: `${manifest.UniqueID}.GameAnything` }));
  files.set(`${root}/content.json`, json({ ...pack, Changes: [...(pack.Changes ?? []), ...mine.Changes] }));
  return { files, root };
}
