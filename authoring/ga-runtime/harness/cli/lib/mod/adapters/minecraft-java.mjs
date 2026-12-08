import { gzipSync, gunzipSync } from 'node:zlib';

// Minecraft Java Edition 1.21.1. A world folder holds a generated level.dat (superflat, no
// region files) and one data pack that builds the challenge on the first load.
export const TARGET = { gameVersion: '1.21.1', dataVersion: 3955, packFormat: 48 };
export const SPAWN = [0, -60, -11];
const KNOWN_COMMANDS = new Set(['scoreboard', 'execute', 'function', 'tellraw', 'title', 'setblock', 'fill', 'summon',
  'kill', 'tp', 'tag', 'gamerule', 'forceload', 'bossbar', 'schedule', 'playsound', 'give', 'gamemode', 'data', 'return',
  'time', 'weather', 'item', 'difficulty', 'clear', 'effect', 'particle', 'spawnpoint', 'setworldspawn', 'trigger']);

// --- NBT (big-endian, named root) -------------------------------------------------------
const TYPES = { end: 0, byte: 1, short: 2, int: 3, long: 4, float: 5, double: 6, string: 8, list: 9, compound: 10 };
export const nbt = {
  byte: (v) => ({ t: 'byte', v }), short: (v) => ({ t: 'short', v }), int: (v) => ({ t: 'int', v }),
  long: (v) => ({ t: 'long', v: BigInt(v) }), float: (v) => ({ t: 'float', v }), double: (v) => ({ t: 'double', v }),
  string: (v) => ({ t: 'string', v }), list: (type, v) => ({ t: 'list', type, v }), compound: (v) => ({ t: 'compound', v }),
};

function encodePayload(tag, out) {
  const fixed = (size, write) => { const b = Buffer.alloc(size); write(b); out.push(b); };
  switch (tag.t) {
    case 'byte': return fixed(1, (b) => b.writeInt8(tag.v));
    case 'short': return fixed(2, (b) => b.writeInt16BE(tag.v));
    case 'int': return fixed(4, (b) => b.writeInt32BE(tag.v));
    case 'long': return fixed(8, (b) => b.writeBigInt64BE(tag.v));
    case 'float': return fixed(4, (b) => b.writeFloatBE(tag.v));
    case 'double': return fixed(8, (b) => b.writeDoubleBE(tag.v));
    case 'string': {
      const bytes = Buffer.from(tag.v, 'utf8');
      fixed(2, (b) => b.writeUInt16BE(bytes.length));
      return out.push(bytes);
    }
    case 'list':
      fixed(5, (b) => { b.writeUInt8(tag.v.length ? TYPES[tag.type] : TYPES.end); b.writeInt32BE(tag.v.length, 1); });
      for (const item of tag.v) encodePayload(item, out);
      return;
    case 'compound':
      for (const [name, child] of Object.entries(tag.v)) {
        out.push(Buffer.from([TYPES[child.t]]));
        encodePayload(nbt.string(name), out);
        encodePayload(child, out);
      }
      return out.push(Buffer.from([0]));
    default: throw new Error(`unknown NBT tag ${tag.t}`);
  }
}

export function encodeNbt(root) {
  const out = [Buffer.from([TYPES.compound])];
  encodePayload(nbt.string(''), out);
  encodePayload(root, out);
  return Buffer.concat(out);
}

/** Minimal reader used by checks: returns plain JS values. */
export function decodeNbt(buffer) {
  let at = 0;
  const names = Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [v, k]));
  const read = (type) => {
    switch (names[type]) {
      case 'byte': return buffer.readInt8(at++);
      case 'short': at += 2; return buffer.readInt16BE(at - 2);
      case 'int': at += 4; return buffer.readInt32BE(at - 4);
      case 'long': at += 8; return buffer.readBigInt64BE(at - 8);
      case 'float': at += 4; return buffer.readFloatBE(at - 4);
      case 'double': at += 8; return buffer.readDoubleBE(at - 8);
      case 'string': { const n = buffer.readUInt16BE(at); at += 2 + n; return buffer.toString('utf8', at - n, at); }
      case 'list': { const t = buffer.readUInt8(at); const n = buffer.readInt32BE(at + 1); at += 5; return Array.from({ length: n }, () => read(t)); }
      case 'compound': {
        const value = {};
        for (let t = buffer.readUInt8(at++); t !== 0; t = buffer.readUInt8(at++)) {
          const name = read(TYPES.string);
          value[name] = read(t);
        }
        return value;
      }
      default: throw new Error(`unsupported NBT type ${type} at byte ${at}`);
    }
  };
  if (buffer.readUInt8(at++) !== TYPES.compound) throw new Error('NBT root is not a compound');
  read(TYPES.string);
  return read(TYPES.compound);
}

export function levelDat({ levelName, packId, seed, extraPacks = [] }) {
  const s = nbt.string;
  const rules = { doDaylightCycle: 'false', doWeatherCycle: 'false', doMobSpawning: 'false', doTraderSpawning: 'false',
    doPatrolSpawning: 'false', doInsomnia: 'false', commandBlockOutput: 'false', sendCommandFeedback: 'false',
    keepInventory: 'true', spawnRadius: '0', announceAdvancements: 'false', doFireTick: 'false', mobGriefing: 'false' };
  const layer = (block, height) => nbt.compound({ block: s(block), height: nbt.int(height) });
  const data = nbt.compound({
    DataVersion: nbt.int(TARGET.dataVersion),
    version: nbt.int(19133),
    Version: nbt.compound({ Id: nbt.int(TARGET.dataVersion), Name: s(TARGET.gameVersion), Series: s('main'), Snapshot: nbt.byte(0) }),
    LevelName: s(levelName),
    GameType: nbt.int(1),
    Difficulty: nbt.byte(0), DifficultyLocked: nbt.byte(0), hardcore: nbt.byte(0),
    allowCommands: nbt.byte(1), initialized: nbt.byte(1), WasModded: nbt.byte(0),
    SpawnX: nbt.int(SPAWN[0]), SpawnY: nbt.int(SPAWN[1]), SpawnZ: nbt.int(SPAWN[2]), SpawnAngle: nbt.float(0),
    Time: nbt.long(0), DayTime: nbt.long(6000), LastPlayed: nbt.long(0),
    raining: nbt.byte(0), rainTime: nbt.int(0), thundering: nbt.byte(0), thunderTime: nbt.int(0), clearWeatherTime: nbt.int(1000000),
    GameRules: nbt.compound(Object.fromEntries(Object.entries(rules).map(([k, v]) => [k, s(v)]))),
    ServerBrands: nbt.list('string', [s('vanilla')]),
    enabled_features: nbt.list('string', [s('minecraft:vanilla')]),
    DataPacks: nbt.compound({ Enabled: nbt.list('string', [s('vanilla'), ...extraPacks.map((id) => s(`file/${id}`)), s(`file/${packId}`)]), Disabled: nbt.list('string', []) }),
    WorldGenSettings: nbt.compound({
      seed: nbt.long(seed), generate_features: nbt.byte(0), bonus_chest: nbt.byte(0),
      dimensions: nbt.compound({
        'minecraft:overworld': nbt.compound({ type: s('minecraft:overworld'), generator: nbt.compound({ type: s('minecraft:flat'), settings: nbt.compound({
          biome: s('minecraft:plains'), features: nbt.byte(0), lakes: nbt.byte(0), structure_overrides: nbt.list('string', []),
          layers: nbt.list('compound', [layer('minecraft:bedrock', 1), layer('minecraft:dirt', 2), layer('minecraft:grass_block', 1)]),
        }) }) }),
        'minecraft:the_nether': nbt.compound({ type: s('minecraft:the_nether'), generator: nbt.compound({ type: s('minecraft:noise'), settings: s('minecraft:nether'),
          biome_source: nbt.compound({ type: s('minecraft:multi_noise'), preset: s('minecraft:nether') }) }) }),
        'minecraft:the_end': nbt.compound({ type: s('minecraft:the_end'), generator: nbt.compound({ type: s('minecraft:noise'), settings: s('minecraft:end'),
          biome_source: nbt.compound({ type: s('minecraft:the_end') }) }) }),
      }),
    }),
  });
  // A zero gzip mtime keeps the bytes reproducible.
  return gzipSync(encodeNbt(nbt.compound({ Data: data })), { level: 9 });
}

export const readLevelDat = (bytes) => decodeNbt(gunzipSync(bytes));

/** JSON text component for a single-quoted SNBT string. */
export const snbtText = (component) => `'${JSON.stringify(component).replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;

/** Returns problems found in generated .mcfunction files. */
export function lintFunctions(files) {
  const problems = [];
  const defined = new Set([...files.keys()].filter((file) => file.endsWith('.mcfunction'))
    .map((file) => file.replace(/^.*data\/([^/]+)\/function\/(.+)\.mcfunction$/, '$1:$2')));
  for (const [file, body] of files) {
    if (!file.endsWith('.mcfunction')) continue;
    String(body).split('\n').forEach((line, index) => {
      const text = line.trim();
      if (!text || text.startsWith('#')) return;
      const where = `${file}:${index + 1}`;
      if (!KNOWN_COMMANDS.has(text.split(' ')[0])) problems.push(`${where}: unknown command "${text.split(' ')[0]}"`);
      if (/\{\{|undefined|NaN/.test(text)) problems.push(`${where}: unresolved value`);
      for (const [, id] of text.matchAll(/function (ga:[a-z0-9_/]+)/g)) if (!defined.has(id)) problems.push(`${where}: missing function ${id}`);
      for (const [, json] of text.matchAll(/^(?:tellraw @a|title @a (?:title|subtitle|actionbar)) (.+)$/g)) {
        try { JSON.parse(json); } catch { problems.push(`${where}: text component is not JSON`); }
      }
    });
  }
  return problems;
}

export const pascal = (id) => id.replace(/(^|-)([a-z0-9])/g, (_, __, c) => c.toUpperCase());

/** World folder + data pack. `content` maps function names to command lines. */
export function files({ plan, content, title }) {
  const folder = `GameAnything-${pascal(plan.templateId)}`;
  const packId = `ga-${plan.templateId}`;
  const out = new Map();
  out.set(`${folder}/level.dat`, levelDat({ levelName: title, packId, seed: 20261207 }));
  const root = `${folder}/datapacks/${packId}`;
  out.set(`${root}/pack.mcmeta`, JSON.stringify({ pack: { pack_format: TARGET.packFormat, description: title } }, null, 2) + '\n');
  out.set(`${root}/data/minecraft/tags/function/load.json`, JSON.stringify({ values: ['ga:load'] }) + '\n');
  out.set(`${root}/data/minecraft/tags/function/tick.json`, JSON.stringify({ values: ['ga:tick'] }) + '\n');
  for (const [name, lines] of Object.entries(content)) {
    out.set(`${root}/data/ga/function/${name}.mcfunction`, lines.flat(Infinity).join('\n') + '\n');
  }
  return { files: out, root: folder };
}

export function check(files, plan, root) {
  const problems = [];
  const folder = root ?? `GameAnything-${pascal(plan.templateId)}`;
  const packId = `ga-${plan.templateId}`;
  const level = files.get(`${folder}/level.dat`);
  const meta = files.get(`${folder}/datapacks/${packId}/pack.mcmeta`);
  if (!level) return [`missing ${folder}/level.dat`];
  if (!meta) return [`missing ${folder}/datapacks/${packId}/pack.mcmeta`];
  try {
    const data = readLevelDat(Buffer.from(level)).Data;
    if (data.DataVersion !== TARGET.dataVersion) problems.push(`level.dat DataVersion ${data.DataVersion} is not ${TARGET.dataVersion}`);
    if (!data.DataPacks?.Enabled?.includes(`file/${packId}`)) problems.push('level.dat does not enable the data pack');
  } catch (error) {
    problems.push(`level.dat cannot be read: ${error.message}`);
  }
  if (JSON.parse(String(meta)).pack?.pack_format !== TARGET.packFormat) problems.push(`pack_format is not ${TARGET.packFormat}`);
  const functions = new Map([...files].filter(([name]) => name.startsWith(`${folder}/datapacks/${packId}/`) && name.endsWith('.mcfunction')).map(([name, body]) => [name, String(body)]));
  if (!functions.size) problems.push('the data pack has no functions');
  return [...problems, ...lintFunctions(functions)];
}

export function installSteps(plan, folder) {
  const zh = plan.locale === 'zh-CN';
  return {
    where: zh
      ? [`把压缩包里的 \`${folder}\` 整个文件夹复制到这个游戏实例的 \`saves\` 目录。`,
        '启动器（如 Prism Launcher、CurseForge）里：实例右键 → 打开文件夹 → `saves`。官方启动器：Windows `%APPDATA%\\.minecraft\\saves`，macOS `~/Library/Application Support/minecraft/saves`，Linux `~/.minecraft/saves`。']
      : [`Copy the whole \`${folder}\` folder from the ZIP into the instance's \`saves\` folder.`,
        'In a launcher such as Prism Launcher or CurseForge: right-click the instance → Open folder → `saves`. Official launcher: Windows `%APPDATA%\\.minecraft\\saves`, macOS `~/Library/Application Support/minecraft/saves`, Linux `~/.minecraft/saves`.'],
    start: zh
      ? [`启动装好依赖的实例 → 单人游戏 → 选择「${plan.title}」→ 进入世界。第一次进入时场地会自动搭建，几秒后聊天栏出现欢迎语。`]
      : [`Start the instance with the dependencies → Singleplayer → "${plan.title}" → Play Selected World. The site builds itself on the first load; the welcome appears in chat a few seconds later.`],
    reset: zh
      ? ['重来一轮：用场地里的「重来」按钮，或点聊天栏里的选项。', '从头开始：删除 `saves` 里的这个世界，再从压缩包复制一次。', `移除：删除 \`saves\` 里的 \`${folder}\`。`]
      : ['Redo a round with the redo button on site or the option in chat.', 'Start over: delete this world from `saves` and copy it again.', `Remove: delete \`${folder}\` from \`saves\`.`],
  };
}

/** Remix: the player's data pack goes into the same world, enabled before ours. */
export function merge({ base, ours, plan, baseName }) {
  const folder = ours.root;
  const files = new Map(ours.files);
  const packDir = baseName.replace(/[^A-Za-z0-9_.-]/g, '_');
  if (packDir === `ga-${plan.templateId}`) throw new Error('the base data pack uses the same name as the challenge');
  for (const [name, body] of base) files.set(`${folder}/datapacks/${packDir}/${name}`, body);
  files.set(`${folder}/level.dat`, levelDat({ levelName: plan.title, packId: `ga-${plan.templateId}`, seed: 20261207, extraPacks: [packDir] }));
  return { files, root: folder };
}
