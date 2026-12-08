// Civilization VI: a mod folder for Documents/My Games/Sid Meier's Civilization VI/Mods.
import { luaProblems } from './lua.mjs';
import { createHash } from 'node:crypto';
import { pascal } from './minecraft-java.mjs';

export function files({ plan, content }) {
  const root = `GameAnything${pascal(plan.templateId)}`;
  return { files: new Map(Object.entries(content).map(([name, body]) => [`${root}/${name}`, body])), root };
}

export function check(files, plan, rootArg, { ignore = new Set() } = {}) {
  const root = rootArg ?? `GameAnything${pascal(plan.templateId)}`;
  const modinfo = [...files].find(([name]) => name.startsWith(`${root}/`) && name.endsWith('.modinfo'));
  if (!modinfo) return ['missing .modinfo'];
  const xml = String(modinfo[1]);
  const problems = [];
  if (!/<Mod id="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}" version="\d+">/.test(xml)) problems.push('.modinfo needs a GUID mod id');
  for (const tag of ['Properties', 'InGameActions', 'Files', 'Name']) {
    if ((xml.match(new RegExp(`<${tag}>`, 'g')) ?? []).length !== (xml.match(new RegExp(`</${tag}>`, 'g')) ?? []).length || !xml.includes(`<${tag}>`)) problems.push(`.modinfo <${tag}> is missing or unbalanced`);
  }
  const listed = [...xml.matchAll(/<File>([^<]+)<\/File>/g)].map((m) => m[1]);
  for (const file of listed) if (!files.has(`${root}/${file}`)) problems.push(`.modinfo lists missing ${file}`);
  for (const [name, body] of files) if (name.endsWith('.lua') && !ignore.has(name)) problems.push(...luaProblems(body, name));
  return problems;
}

export function installSteps(plan, folder) {
  const zh = plan.locale === 'zh-CN';
  return {
    where: zh
      ? [`把 \`${folder}\` 文件夹放进 \`文档/My Games/Sid Meier's Civilization VI/Mods\`（macOS：\`~/Library/Application Support/Sid Meier's Civilization VI/Sid Meier's Civilization VI/Mods\`）。`]
      : [`Put the \`${folder}\` folder in \`Documents/My Games/Sid Meier's Civilization VI/Mods\` (macOS: \`~/Library/Application Support/Sid Meier's Civilization VI/Sid Meier's Civilization VI/Mods\`).`],
    start: zh
      ? ['主菜单 → 附加内容 → 启用这个 Mod（同时启用「风云变幻」）→ 单人游戏 → 开新局。']
      : ['Main menu → Additional Content → enable this mod (with Gathering Storm) → Single Player → start a new game.'],
    reset: zh
      ? ['重来：开一局新游戏，检查点从头开始。', `移除：在附加内容里停用，或删除 \`${folder}\`。已用这个 Mod 的存档需要它才能读取。`]
      : ['Start over: start a new game; checkpoints restart.', `Remove: disable it in Additional Content or delete \`${folder}\`. Saves made with the mod need it to load.`],
  };
}

/** Remix: the player's mod gets a new ID and the challenge's gameplay script. */
export function merge({ base, ours, baseName }) {
  const root = `${baseName}GameAnything`;
  const files = new Map();
  const [modinfoName, modinfoBody] = [...base].find(([name]) => name.endsWith('.modinfo')) ?? [];
  if (!modinfoName) throw new Error('the base mod has no .modinfo');
  for (const [name, body] of base) if (name !== modinfoName) files.set(`${root}/${name}`, body);
  const scripts = [...ours.files].filter(([name]) => name.endsWith('.lua'));
  for (const [name, body] of scripts) files.set(`${root}/GameAnything/${name.split('/').pop()}`, body);
  const h = createHash('sha256').update(`game-anything-remix:${modinfoBody}`).digest('hex');
  const guid = `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
  const list = scripts.map(([name]) => `GameAnything/${name.split('/').pop()}`);
  const action = `    <AddGameplayScripts id="GameAnything_Remix_Script">\n${list.map((f) => `      <File>${f}</File>`).join('\n')}\n    </AddGameplayScripts>\n`;
  let xml = String(modinfoBody).replace(/<Mod id="[^"]+"/, `<Mod id="${guid}"`).replace(/<Name>([^<]*)<\/Name>/, '<Name>$1 + Game-Anything</Name>');
  xml = xml.includes('</InGameActions>') ? xml.replace(/[ \t]*<\/InGameActions>/, `${action}  </InGameActions>`) : xml.replace('</Mod>', `  <InGameActions>\n${action}  </InGameActions>\n</Mod>`);
  const fileRows = list.map((f) => `    <File>${f}</File>`).join('\n');
  xml = xml.includes('</Files>') ? xml.replace(/[ \t]*<\/Files>/, `${fileRows}\n  </Files>`) : xml.replace('</Mod>', `  <Files>\n${fileRows}\n  </Files>\n</Mod>`);
  files.set(`${root}/${root}.modinfo`, xml);
  return { files, root };
}
