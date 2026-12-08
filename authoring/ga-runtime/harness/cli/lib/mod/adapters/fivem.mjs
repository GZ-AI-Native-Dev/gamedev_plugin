// GTA V on FiveM: one server resource folder for the host's resources/ directory.
import { luaProblems } from './lua.mjs';

export function files({ plan, content }) {
  const root = `ga-${plan.templateId}`;
  return { files: new Map(Object.entries(content).map(([name, body]) => [`${root}/${name}`, body])), root };
}

export function check(files, plan, rootArg, { ignore = new Set() } = {}) {
  const root = rootArg ?? `ga-${plan.templateId}`;
  const manifest = files.get(`${root}/fxmanifest.lua`);
  if (!manifest) return ['missing fxmanifest.lua'];
  const text = String(manifest);
  const problems = [];
  if (!/^fx_version '(cerulean|bodacious|adamant)'/m.test(text)) problems.push('fxmanifest.lua needs a current fx_version');
  if (!/^game 'gta5'/m.test(text)) problems.push("fxmanifest.lua must target game 'gta5'");
  for (const [, script] of text.matchAll(/_script '([^']+)'/g)) if (!files.has(`${root}/${script}`)) problems.push(`fxmanifest.lua lists missing ${script}`);
  for (const [name, body] of files) if (name.endsWith('.lua') && !ignore.has(name)) problems.push(...luaProblems(body, name));
  const events = (pattern) => new Set([...[...files.values()].map(String).join('\n').matchAll(pattern)].map((m) => m[1]));
  const registered = events(/RegisterNetEvent\('([^']+)'/g);
  for (const event of events(/Trigger(?:Server|Client)Event\('(ga:[^']+)'/g)) if (!registered.has(event)) problems.push(`event ${event} is triggered but never registered`);
  return problems;
}

export function installSteps(plan, folder) {
  const zh = plan.locale === 'zh-CN';
  return {
    where: zh
      ? [`房主：把 \`${folder}\` 文件夹放进 FXServer 的 \`resources\` 目录，在 \`server.cfg\` 里加一行 \`ensure ${folder}\`。`]
      : [`Host: put the \`${folder}\` folder in the FXServer \`resources\` directory and add \`ensure ${folder}\` to \`server.cfg\`.`],
    start: zh
      ? ['房主重启服务器；玩家用 FiveM 客户端连接这个服务器。地图上的配送站图标就是起点。调度员在聊天框输入 `/ga_dispatch` 查看本班状态。']
      : ['The host restarts the server; players connect with the FiveM client. The depot icon on the map is the start. The dispatcher types `/ga_dispatch` in chat to see the shift.'],
    reset: zh
      ? ['重来一班：`/ga_dispatch redo`；下一班：`/ga_dispatch next`。', `移除：从 \`server.cfg\` 删掉 \`ensure ${folder}\`，再删除文件夹。`]
      : ['Redo a shift: `/ga_dispatch redo`; next shift: `/ga_dispatch next`.', `Remove: delete \`ensure ${folder}\` from \`server.cfg\`, then the folder.`],
  };
}

/** Remix: the challenge's scripts join the player's resource under ga_ names. */
export function merge({ base, ours, baseName }) {
  const root = `${baseName}-ga`;
  const files = new Map();
  for (const [name, body] of base) files.set(`${root}/${name}`, body);
  const add = [];
  for (const [name, body] of ours.files) {
    const file = name.slice(ours.root.length + 1);
    if (file === 'fxmanifest.lua') continue;
    files.set(`${root}/ga_${file}`, body);
  }
  const manifest = String(ours.files.get(`${ours.root}/fxmanifest.lua`));
  for (const [, kind, file] of manifest.matchAll(/^(shared|server|client)_script '([^']+)'/gm)) add.push(`${kind}_script 'ga_${file}'`);
  files.set(`${root}/fxmanifest.lua`, `${String(base.get('fxmanifest.lua')).trimEnd()}\n\n-- Game-Anything\n${add.join('\n')}\n`);
  return { files, root };
}
