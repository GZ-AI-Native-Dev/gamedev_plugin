// Redstone Gate: the player wires levers to an output; the tester flips every lever
// combination, reads the real block state and leaves the levers on the first wrong case.
const Y = -60;
const LEVER_Z = -4;
const OUT = [0, Y, 7];
const SETTLE_TICKS = 20;
const leverX = (inputs) => (inputs === 2 ? [-2, 2] : [-4, 0, 4]);

export const BRIEFS = {
  'door-and': { inputs: 2, output: 'door', truth: '0001' },
  'door-or': { inputs: 2, output: 'door', truth: '0111' },
  'door-xor': { inputs: 2, output: 'door', truth: '0110' },
  'greenhouse-alarm': { inputs: 3, output: 'lamp', truth: '01110000' },
  majority: { inputs: 3, output: 'lamp', truth: '00010111' },
};

const TEXT = {
  'zh-CN': {
    welcome: '欢迎来到红石实验室。墙上写着这间实验室的要求。用红石把拉杆接到输出上，然后按「测试」。',
    test: '▶ 测试', clear: '清空接线', next: '下一间 →', menu: '实验台：',
    on: '开', off: '关', lit: '亮', dark: '灭', open: '开', shut: '关',
    output: { door: '门', lamp: '报警灯' },
    briefs: {
      'door-and': { labels: ['左开关', '右开关'], text: '要求：两个开关都打开时，门才开。' },
      'door-or': { labels: ['左开关', '右开关'], text: '要求：任一开关打开，门就开。' },
      'door-xor': { labels: ['楼下开关', '楼上开关'], text: '要求：楼梯灯式的门。拨动任何一个开关都要改变门的状态。' },
      'greenhouse-alarm': { labels: ['门开着', '窗开着', '暖气开着'], text: '要求：温室的门或窗开着，并且暖气没开时，报警灯亮。暖气开着就不用报警。' },
      majority: { labels: ['传感器 1', '传感器 2', '传感器 3'], text: '要求：三个传感器里至少两个触发时，报警灯亮。' },
      custom: { labels: ['A', 'B', 'C'], text: '要求：只在下面列出的组合下通电。' },
    },
    needOn: '需要通电的组合：', testing: '测试台开始拨开关……', busy: '测试还在进行。',
    pass: '全部组合正确！', passSub: '这条电路符合要求', wrong: (n) => ` 种组合输出不对。`,
    stopped: '拉杆已停在第一种出错的组合上，去看看信号走到了哪里。', expect: '应为 ', done: '最后一间实验室也通过了。',
    cleared: '接线已清空。', nextLocked: '先让这一间通过测试。', lab: (n, total) => `实验室 ${n} / ${total}`,
  },
  en: {
    welcome: 'Welcome to the redstone lab. The brief is on the wall. Wire the levers to the output with redstone, then press TEST.',
    test: '▶ Test', clear: 'Clear wiring', next: 'Next lab →', menu: 'Bench: ',
    on: 'on', off: 'off', lit: 'lit', dark: 'dark', open: 'open', shut: 'shut',
    output: { door: 'door', lamp: 'alarm lamp' },
    briefs: {
      'door-and': { labels: ['Left lever', 'Right lever'], text: 'Brief: the door opens only when both levers are on.' },
      'door-or': { labels: ['Left lever', 'Right lever'], text: 'Brief: the door opens when either lever is on.' },
      'door-xor': { labels: ['Downstairs', 'Upstairs'], text: 'Brief: a stairway door. Flipping either lever must change the door.' },
      'greenhouse-alarm': { labels: ['Door open', 'Window open', 'Heater on'], text: 'Brief: the alarm lights when the greenhouse door or window is open and the heater is off. With the heater on, no alarm.' },
      majority: { labels: ['Sensor 1', 'Sensor 2', 'Sensor 3'], text: 'Brief: the alarm lights when at least two of the three sensors trip.' },
      custom: { labels: ['A', 'B', 'C'], text: 'Brief: power the output only in the combinations listed below.' },
    },
    needOn: 'Output on for: ', testing: 'The tester is flipping the levers…', busy: 'The test is still running.',
    pass: 'Every combination is right!', passSub: 'The circuit meets the brief', wrong: () => ' combination(s) gave the wrong output.',
    stopped: 'The levers are left on the first wrong combination. Follow the signal from there.', expect: 'should be ', done: 'The last lab passed too.',
    cleared: 'Wiring cleared.', nextLocked: 'Pass this lab first.', lab: (n, total) => `Lab ${n} of ${total}`,
  },
};

/** Normalizes rounds: known briefs fix inputs, output and truth. Returns problems too. */
export function checkParams(params) {
  const problems = [];
  params.rounds.forEach((round, i) => {
    const known = BRIEFS[round.brief];
    if (known) {
      for (const key of ['inputs', 'output', 'truth']) {
        if (round[key] !== undefined && round[key] !== known[key]) problems.push(`rounds[${i}].${key} must be ${JSON.stringify(known[key])} for brief ${round.brief}`);
      }
    } else if (round.truth?.length !== 2 ** round.inputs) {
      problems.push(`rounds[${i}].truth must have ${2 ** round.inputs} digits for ${round.inputs} inputs`);
    }
    const truth = known?.truth ?? round.truth ?? '';
    if (truth && (!truth.includes('1') || !truth.includes('0'))) problems.push(`rounds[${i}].truth must have both on and off cases`);
  });
  return problems;
}

const resolved = (round) => ({ ...round, ...BRIEFS[round.brief] });
const sc = (name) => ({ score: { name, objective: 'ga' } });
const tell = (component) => `tellraw @a ${JSON.stringify(component)}`;
const snbt = (component) => `'${JSON.stringify(component).replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
const button = (label, value, color) => ({ text: `[${label}]`, color, clickEvent: { action: 'run_command', value: `/trigger ga_act set ${value}` } });

export function content(params, locale) {
  const t = TEXT[locale];
  const rounds = params.rounds.map(resolved);
  const f = {};
  const menu = tell(['', { text: t.menu, color: 'gold' }, button(t.test, 1, 'green'), ' ', button(t.clear, 2, 'yellow'), ' ', button(t.next, 3, 'light_purple')]);
  const outputOn = (round) => round.output === 'door' ? `minecraft:iron_door[half=lower,open=true]` : 'minecraft:redstone_lamp[lit=true]';
  const placeOutput = (round) => round.output === 'door'
    ? [`setblock ${OUT.join(' ')} minecraft:iron_door[half=lower,facing=north]`, `setblock ${OUT[0]} ${Y + 1} ${OUT[2]} minecraft:iron_door[half=upper,facing=north]`]
    : [`setblock ${OUT.join(' ')} minecraft:redstone_lamp`];
  const labels = (round) => t.briefs[round.brief].labels.slice(0, round.inputs);
  const state = (round, k) => labels(round).map((label, bit) => `${label} ${(k >> bit) & 1 ? t.on : t.off}`).join(' · ');

  f.load = [
    'scoreboard objectives add ga dummy',
    'scoreboard objectives add ga_act trigger',
    'execute unless score #built ga matches 0.. run scoreboard players set #built ga 0',
    'execute unless score #round ga matches 1.. run scoreboard players set #round ga 1',
    'execute unless score #testing ga matches 0.. run scoreboard players set #testing ga 0',
    'execute unless score #passed ga matches 0.. run scoreboard players set #passed ga 0',
    `scoreboard players set #rounds ga ${rounds.length}`,
    'forceload add -12 -16 12 12',
  ];
  f.tick = [
    'execute if score #built ga matches 0 if loaded -12 -60 -16 if loaded 12 -60 12 run function ga:build',
    'scoreboard players enable @a ga_act',
    'execute as @a[scores={ga_act=1..}] run function ga:act',
    'execute if score #built ga matches 1 as @a[tag=!ga_seen] run function ga:welcome',
  ];
  f.act = [
    'execute if score @s ga_act matches 1 run function ga:test',
    'execute if score @s ga_act matches 2 run function ga:clear',
    'execute if score @s ga_act matches 3 run function ga:next',
    'execute if score @s ga_act matches 4 run function ga:brief',
    'scoreboard players set @s ga_act 0',
  ];
  f.welcome = ['tag @s add ga_seen', 'gamemode creative @s', 'tp @s 0 -60 -11 facing 0 -59 6', tell({ text: t.welcome, color: 'white' }), 'function ga:brief'];
  const desk = [['test', -2, t.test], ['clear', 0, t.clear], ['next', 2, t.next]];
  f.build = [
    'fill -12 -61 -16 12 -61 12 minecraft:grass_block',
    'fill -12 -60 -16 12 -45 12 minecraft:air',
    'fill -8 -61 -6 8 -61 9 minecraft:smooth_stone',
    'fill -8 -60 10 8 -55 10 minecraft:white_concrete',
    'fill -4 -61 -12 4 -61 -8 minecraft:spruce_planks',
    ...desk.flatMap(([fn, x, label]) => [
      `setblock ${x} -61 -9 minecraft:command_block{Command:"function ga:${fn}"}`,
      `setblock ${x} -60 -9 minecraft:stone_button[face=floor,facing=south]`,
      `summon minecraft:text_display ${x}.5 -59.2 -9.5 {billboard:"center",text:${snbt({ text: label, color: 'gold' })}}`,
    ]),
    'scoreboard players set #built ga 1',
    'function ga:start_round',
  ];
  f.start_round = [
    'scoreboard players set #testing ga 0',
    'scoreboard players set #passed ga 0',
    'kill @e[type=minecraft:text_display,tag=ga_round]',
    'fill -8 -60 -6 8 -56 9 minecraft:air',
    ...rounds.map((_, i) => `execute if score #round ga matches ${i + 1} run function ga:r${i + 1}_setup`),
    'execute if score #built ga matches 1 run function ga:brief',
  ];
  f.clear = [
    `execute if score #testing ga matches 1 run return run ${tell({ text: t.busy, color: 'gray' })}`,
    'function ga:start_round',
    tell({ text: t.cleared, color: 'gray' }),
  ];
  f.next = [
    `execute unless score #passed ga matches 1 run return run ${tell({ text: t.nextLocked, color: 'gray' })}`,
    `execute if score #round ga >= #rounds ga run return run ${tell({ text: t.done, color: 'gray' })}`,
    'scoreboard players add #round ga 1',
    'function ga:start_round',
  ];
  f.test = [
    `execute if score #testing ga matches 1 run return run ${tell({ text: t.busy, color: 'gray' })}`,
    'scoreboard players set #testing ga 1',
    'scoreboard players set #wrong ga 0',
    'scoreboard players set #first ga -1',
    tell({ text: t.testing, color: 'gray' }),
    ...rounds.map((_, i) => `execute if score #round ga matches ${i + 1} run function ga:r${i + 1}_case_0`),
  ];
  f.brief = rounds.map((_, i) => `execute if score #round ga matches ${i + 1} run function ga:r${i + 1}_brief`);
  f.brief.push(menu);

  rounds.forEach((round, index) => {
    const r = `r${index + 1}`;
    const xs = leverX(round.inputs);
    const combos = 2 ** round.inputs;
    const brief = t.briefs[round.brief];
    f[`${r}_setup`] = [
      ...xs.map((x) => `setblock ${x} ${Y} ${LEVER_Z} minecraft:lever[face=floor,facing=north,powered=false]`),
      ...placeOutput(round),
      ...labels(round).map((label, bit) =>
        `summon minecraft:text_display ${xs[bit]}.5 -58.8 ${LEVER_Z}.5 {Tags:["ga_round"],billboard:"center",text:${snbt({ text: label, color: 'aqua' })}}`),
      `summon minecraft:text_display ${OUT[0]}.5 -57.4 ${OUT[2]}.5 {Tags:["ga_round"],billboard:"center",text:${snbt({ text: t.output[round.output], color: 'gold' })}}`,
      `summon minecraft:text_display 0.5 -56.5 9.4 {Tags:["ga_round"],billboard:"fixed",line_width:260,text:${snbt({ text: brief.text, color: 'black' })}}`,
    ];
    const needed = [...round.truth].map((bit, k) => (bit === '1' ? state(round, k) : null)).filter(Boolean);
    f[`${r}_brief`] = [
      tell({ text: t.lab(index + 1, rounds.length), color: 'gold', bold: true }),
      tell({ text: brief.text, color: 'yellow' }),
      ...(round.brief === 'custom' ? [tell({ text: t.needOn + needed.join(' | '), color: 'yellow' })] : []),
    ];
    for (let k = 0; k < combos; k++) {
      f[`${r}_set_${k}`] = xs.map((x, bit) => `setblock ${x} ${Y} ${LEVER_Z} minecraft:lever[face=floor,facing=north,powered=${(k >> bit) & 1 ? 'true' : 'false'}]`);
      f[`${r}_case_${k}`] = [
        ...(k === 0 ? placeOutput(round).map((cmd) => `execute unless block ${OUT.join(' ')} ${round.output === 'door' ? 'minecraft:iron_door' : 'minecraft:redstone_lamp'} run ${cmd}`) : []),
        `function ga:${r}_set_${k}`,
        `schedule function ga:${r}_check_${k} ${SETTLE_TICKS}t`,
      ];
      const expected = round.truth[k] === '1';
      const word = (on) => round.output === 'door' ? (on ? t.open : t.shut) : (on ? t.lit : t.dark);
      const row = (on) => ['', { text: `${state(round, k)} → ${t.output[round.output]} ${word(on)} `, color: 'white' },
        on === expected ? { text: '✓', color: 'green' } : { text: `✗ ${t.expect}${word(expected)}`, color: 'red' }];
      f[`${r}_check_${k}`] = [
        'scoreboard players set #out ga 0',
        `execute if block ${OUT.join(' ')} ${outputOn(round)} run scoreboard players set #out ga 1`,
        `execute if score #out ga matches 1 run tellraw @a ${JSON.stringify(row(true))}`,
        `execute if score #out ga matches 0 run tellraw @a ${JSON.stringify(row(false))}`,
        `execute if score #out ga matches ${expected ? 0 : 1} run scoreboard players add #wrong ga 1`,
        `execute if score #out ga matches ${expected ? 0 : 1} if score #first ga matches -1 run scoreboard players set #first ga ${k}`,
        k + 1 < combos ? `function ga:${r}_case_${k + 1}` : `function ga:${r}_done`,
      ];
    }
    f[`${r}_done`] = [
      'scoreboard players set #testing ga 0',
      'execute if score #wrong ga matches 0 run scoreboard players set #passed ga 1',
      `execute if score #wrong ga matches 0 run title @a title ${JSON.stringify({ text: t.pass, color: 'green' })}`,
      `execute if score #wrong ga matches 0 run title @a subtitle ${JSON.stringify({ text: t.passSub, color: 'white' })}`,
      'execute if score #wrong ga matches 0 run playsound minecraft:ui.toast.challenge_complete master @a 0 -60 -9 1 1',
      `execute if score #wrong ga matches 1.. run tellraw @a ${JSON.stringify(['', { ...sc('#wrong'), color: 'red', bold: true }, { text: t.wrong(), color: 'red' }])}`,
      `execute if score #wrong ga matches 1.. run tellraw @a ${JSON.stringify({ text: t.stopped, color: 'white' })}`,
      'execute if score #wrong ga matches 1.. run playsound minecraft:block.note_block.bass master @a 0 -60 -9 1 0.6',
      ...Array.from({ length: combos }, (_, k) => `execute if score #first ga matches ${k} run function ga:${r}_set_${k}`),
      `execute if score #wrong ga matches 0 if score #round ga < #rounds ga run tellraw @a ${JSON.stringify(['', button(t.next, 3, 'light_purple')])}`,
      `execute if score #wrong ga matches 0 if score #round ga >= #rounds ga run tellraw @a ${JSON.stringify({ text: t.done, color: 'light_purple' })}`,
    ];
  });
  return f;
}
