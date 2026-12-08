// Terraria tModLoader: mod source for ModSources/, built once with Develop Mods → Build + Reload.
import { csharpProblems } from './csharp.mjs';

const rootOf = (plan) => `GameAnything${plan.templateId.replace(/(^|-)([a-z0-9])/g, (_, __, c) => c.toUpperCase())}`;

export function files({ plan, content }) {
  const root = rootOf(plan);
  return { files: new Map(Object.entries(content).map(([name, body]) => [`${root}/${name}`, body])), root };
}

export function check(files, plan, rootArg, { ignore = new Set() } = {}) {
  const root = rootArg ?? rootOf(plan);
  const problems = [];
  const build = files.get(`${root}/build.txt`);
  if (!build || !/^displayName = .+$/m.test(String(build)) || !/^version = \d+(\.\d+)+$/m.test(String(build))) problems.push('build.txt needs displayName and version');
  if (!files.has(`${root}/${root}.csproj`)) problems.push(`missing ${root}.csproj`);
  const sources = [...files].filter(([name]) => name.endsWith('.cs'));
  const all = sources.map(([, body]) => String(body)).join('\n');
  problems.push(...sources.filter(([name]) => !ignore.has(name)).flatMap(([name, body]) => csharpProblems(body, name)));
  if ((all.match(/class \w+\s*:\s*Mod\b/g) ?? []).length !== 1) problems.push('needs exactly one Mod class');
  const ours = sources.filter(([name]) => !ignore.has(name)).map(([, body]) => String(body)).join('\n');
  const items = [...ours.matchAll(/class (\w+) : ModItem/g)].map((m) => m[1]);
  const hjson = [...files].filter(([name]) => name.endsWith('.hjson') && !ignore.has(name));
  if (items.length && !hjson.length) problems.push('no localization file names the items');
  for (const [name, body] of hjson) {
    for (const item of items) if (!String(body).includes(`${item}: {`)) problems.push(`${name} has no name for ${item}`);
  }
  for (const item of items) {
    const block = ours.slice(ours.indexOf(`class ${item} : ModItem`));
    if (!/override string Texture/.test(block.slice(0, 400)) && ![...files.keys()].some((name) => name.endsWith(`/${item}.png`))) problems.push(`${item} has no texture`);
  }
  return problems;
}

export function installSteps(plan, folder) {
  const zh = plan.locale === 'zh-CN';
  return {
    where: zh
      ? [`把 \`${folder}\` 文件夹放进 \`文档/My Games/Terraria/tModLoader/ModSources\`（Linux：\`~/.local/share/Terraria/tModLoader/ModSources\`）。`]
      : [`Put the \`${folder}\` folder in \`Documents/My Games/Terraria/tModLoader/ModSources\` (Linux: \`~/.local/share/Terraria/tModLoader/ModSources\`).`],
    start: zh
      ? ['启动 tModLoader → Workshop → Develop Mods → 找到这个 Mod → Build + Reload（只需一次）。进入任意世界，聊天栏会出现第一张委托。']
      : ['Start tModLoader → Workshop → Develop Mods → find this mod → Build + Reload (once). Enter any world; the first commission appears in chat.'],
    reset: zh
      ? ['重来：换一个角色，委托进度跟着角色保存。', '移除：Workshop → Manage Mods 里停用。']
      : ['Start over: use a new character; progress is saved per character.', 'Remove: disable it in Workshop → Manage Mods.'],
  };
}

/** Remix: the challenge's items join the player's mod source under its own name. */
export function merge({ base, ours, baseName }) {
  const root = baseName;
  const files = new Map();
  for (const [name, body] of base) files.set(`${root}/${name}`, body);
  for (const [name, body] of ours.files) {
    const file = name.slice(ours.root.length + 1);
    if (['build.txt', 'description.txt'].includes(file) || file.endsWith('.csproj')) continue;
    files.set(`${root}/${file.startsWith('Localization/') ? file : `GameAnything/${file}`}`, body);
  }
  return { files, root };
}
