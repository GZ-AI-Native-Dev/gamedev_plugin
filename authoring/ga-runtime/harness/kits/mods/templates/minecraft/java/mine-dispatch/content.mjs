// Mine Dispatch on Create: an ore wall regrows one block per vein per step, the player's own
// drills and belts carry the ore, and the dock unloads a fixed number of items per step from a
// one-slot staging barrel. When the dock is the limit the barrel fills and the belt backs up.
const Y = -60;
const WALL_X = -12;
const VEIN_SLOTS = 9;
const veinZ = (i) => i;
const MOTOR = [-9, Y, -3];
const DOCK = [10, Y, 4];
const STEP_TICKS = 20;
const DOCK_FULL = 48;

const TEXT = {
  'zh-CN': {
    welcome: '你是这座矿场的值班调度。左边矿墙会按「矿脉」数量长出铁矿；用背包里的 Create 零件，从创造马达接出钻头和传送带，把矿运进右边码头的木桶。码头每秒只卸得动「卸货位」那么多。',
    menu: '调度台：', addVein: '＋矿脉', addRpm: '＋马达转速', addBay: '＋卸货位', run: '▶ 开班', retry: '↺ 重来这一班', next: '下一班 →', kit: '补零件',
    round: (n, total) => `第 ${n} / ${total} 班`,
    budget: (b) => `这一班可以加 ${b} 处产能。先搭好产线，再决定花在哪里。`,
    running: '正在开班，等这一班结束。', afterShift: '这一班结束了。点「重来这一班」换个分配，或者去「下一班」。',
    noBudget: '预算用完了。点「开班」看结果。', spent: '已加：', vein: '矿脉', rpm: '转速', bay: '卸货位',
    shiftStart: '开班！盯住传送带和码头木桶。', delivered: '本班到货', record: '这一班最好成绩', perMin: '件',
    dockFull: '码头木桶堆满了，传送带在排队：卸货位卸不过来。',
    wallFull: '矿墙上的矿没被挖走：钻头和传送带跟不上（转速或产线）。',
    wallEmpty: '矿墙几乎被挖空：矿脉长得不够快。',
    nextHint: '下一班的条件会变，上一班的办法未必还管用。', done: '最后一班跑完了。可以重来再试。', finishFirst: '先跑完这一班。',
    actionbar: ['到货 ', ' · 码头存货 ', ' · 墙上剩矿 '], dockLabel: '码头（每秒卸货位数量的矿）', wallLabel: '矿墙（每秒按矿脉数长矿）', motorLabel: '创造马达',
    locked: '封存',
  },
  en: {
    welcome: 'You run the shift at this mine. The wall on the left grows iron ore, one block per vein each second. Use the Create parts in your inventory to run drills and belts from the creative motor to the barrel at the dock on the right. The dock unloads only as many items per second as it has bays.',
    menu: 'Control desk: ', addVein: '+Vein', addRpm: '+Motor RPM', addBay: '+Bay', run: '▶ Run shift', retry: '↺ Redo shift', next: 'Next shift →', kit: 'Refill parts',
    round: (n, total) => `Shift ${n} of ${total}`,
    budget: (b) => `You can add ${b} unit(s) of capacity this shift. Build the line first, then decide where to spend.`,
    running: 'The shift is running.', afterShift: 'This shift is over. Redo it with a different plan or go to the next shift.',
    noBudget: 'Budget spent. Run the shift to see the result.', spent: 'Added: ', vein: 'veins', rpm: 'RPM', bay: 'bays',
    shiftStart: 'Shift started. Watch the belt and the dock barrel.', delivered: 'Delivered this shift', record: 'Best this shift', perMin: 'items',
    dockFull: 'The dock barrel is full and the belt is queueing: the bays cannot keep up.',
    wallFull: 'Ore is left on the wall: the drills and belt cannot keep up (speed or line).',
    wallEmpty: 'The wall is mined bare: the veins do not grow ore fast enough.',
    nextHint: 'The next shift has different conditions; the last fix may not help.', done: 'That was the last shift. Redo it to try again.', finishFirst: 'Run this shift first.',
    actionbar: ['Delivered ', ' · at the dock ', ' · ore on the wall '], dockLabel: 'Dock (unloads one item per bay each second)', wallLabel: 'Ore wall (one block per vein each second)', motorLabel: 'Creative motor',
    locked: 'Sealed',
  },
};

/** Each round must leave a decision and move the situation. */
export function checkParams(params) {
  const problems = [];
  const keys = ['veins', 'rpm', 'bays'];
  params.rounds.forEach((round, i) => {
    if (round.veins + round.budget > VEIN_SLOTS) problems.push(`rounds[${i}]: veins plus budget must fit ${VEIN_SLOTS} wall slots`);
    if (round.rpm * 2 ** round.budget > 256) problems.push(`rounds[${i}]: rpm doubled by the whole budget must stay within 256`);
    if (i > 0 && keys.every((key) => round[key] === params.rounds[i - 1][key])) problems.push(`rounds[${i}]: must change veins, rpm or bays from the previous shift`);
  });
  return problems;
}

const sc = (name) => ({ score: { name, objective: 'ga' } });
const tell = (component) => `tellraw @a ${JSON.stringify(component)}`;
const snbt = (component) => `'${JSON.stringify(component).replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
const button = (label, value, color) => ({ text: `[${label}]`, color, clickEvent: { action: 'run_command', value: `/trigger ga_act set ${value}` } });
const at = (pos) => pos.join(' ');
const onRound = (i, command) => `execute if score #round ga matches ${i + 1} run ${command}`;

export function content(params, locale) {
  const t = TEXT[locale];
  const { rounds, shiftSteps: steps } = params;
  const f = {};
  const menu = tell(['', { text: t.menu, color: 'gold' }, button(t.addVein, 1, 'aqua'), ' ', button(t.addRpm, 2, 'aqua'), ' ',
    button(t.addBay, 3, 'aqua'), ' ', button(t.run, 4, 'green'), ' ', button(t.retry, 5, 'yellow'), ' ', button(t.next, 6, 'light_purple'), ' ', button(t.kit, 8, 'gray')]);
  const dockSlot = `block ${at(DOCK)} Items[{Slot:0b}]`;

  f.load = [
    'scoreboard objectives add ga dummy',
    'scoreboard objectives add ga_act trigger',
    'execute unless score #built ga matches 0.. run scoreboard players set #built ga 0',
    'execute unless score #round ga matches 1.. run scoreboard players set #round ga 1',
    'execute unless score #phase ga matches 0.. run scoreboard players set #phase ga 0',
    `scoreboard players set #steps ga ${steps}`,
    `scoreboard players set #rounds ga ${rounds.length}`,
    `scoreboard players set #full ga ${DOCK_FULL}`,
    'forceload add -16 -16 16 16',
  ];
  f.tick = [
    'execute if score #built ga matches 0 if loaded -16 -60 -16 if loaded 16 -60 16 run function ga:build',
    'scoreboard players enable @a ga_act',
    'execute as @a[scores={ga_act=1..}] run function ga:act',
    'execute if score #built ga matches 1 as @a[tag=!ga_seen] run function ga:welcome',
    'execute if score #built ga matches 1 run scoreboard players add #tick ga 1',
    `execute if score #built ga matches 1 if score #tick ga matches ${STEP_TICKS}.. run function ga:step`,
  ];
  f.act = [
    'execute if score @s ga_act matches 1 run function ga:add_veins',
    'execute if score @s ga_act matches 2 run function ga:add_rpm',
    'execute if score @s ga_act matches 3 run function ga:add_bays',
    'execute if score @s ga_act matches 4 run function ga:run',
    'execute if score @s ga_act matches 5 run function ga:retry',
    'execute if score @s ga_act matches 6 run function ga:next',
    'execute if score @s ga_act matches 7 run function ga:brief',
    'execute if score @s ga_act matches 8 run function ga:kit',
    'scoreboard players set @s ga_act 0',
  ];
  f.welcome = ['tag @s add ga_seen', 'gamemode creative @s', 'tp @s 0 -60 -11 facing 0 -59 4', tell({ text: t.welcome, color: 'white' }), 'function ga:kit', 'function ga:brief'];
  f.kit = [
    'give @a create:mechanical_drill 6', 'give @a create:shaft 32', 'give @a create:cogwheel 8', 'give @a create:belt_connector 8',
    'give @a create:andesite_funnel 4', 'give @a create:andesite_casing 8', 'give @a create:wrench 1', 'give @a create:goggles 1',
  ];

  const desk = [['add_veins', -4, t.addVein], ['add_rpm', -2, t.addRpm], ['add_bays', 0, t.addBay], ['run', 2, t.run], ['retry', 4, t.retry], ['next', 6, t.next]];
  f.build = [
    'fill -16 -61 -16 16 -61 16 minecraft:grass_block',
    'fill -16 -60 -16 16 -45 16 minecraft:air',
    'fill -14 -61 -6 14 -61 12 minecraft:smooth_stone',
    `fill ${WALL_X - 1} ${Y} -1 ${WALL_X - 1} ${Y + 2} ${VEIN_SLOTS} minecraft:polished_deepslate`,
    'fill -7 -61 -14 7 -61 -8 minecraft:spruce_planks',
    ...desk.flatMap(([fn, x, label]) => [
      `setblock ${x} -61 -9 minecraft:command_block{Command:"function ga:${fn}"}`,
      `setblock ${x} -60 -9 minecraft:stone_button[face=floor,facing=south]`,
      `summon minecraft:text_display ${x}.5 -59.2 -9.5 {billboard:"center",text:${snbt({ text: label, color: 'gold' })}}`,
    ]),
    `setblock ${at(DOCK)} minecraft:barrel[facing=up]`,
    `summon minecraft:text_display ${WALL_X}.5 -56.5 4.5 {billboard:"center",text:${snbt({ text: t.wallLabel, color: 'white' })}}`,
    `summon minecraft:text_display ${DOCK[0]}.5 -58 ${DOCK[2]}.5 {billboard:"center",text:${snbt({ text: t.dockLabel, color: 'white' })}}`,
    `summon minecraft:text_display ${MOTOR[0]}.5 -58.5 ${MOTOR[2]}.5 {billboard:"center",text:${snbt({ text: t.motorLabel, color: 'white' })}}`,
    'scoreboard players set #built ga 1',
    'function ga:start_round',
  ];
  // Re-placing the motor makes Create pick up the new speed.
  f.place_motor = [
    `setblock ${at(MOTOR)} minecraft:air`,
    ...Array.from({ length: 6 }, (_, k) => {
      const rpm = 8 * 2 ** k;
      return `execute if score #rpm ga matches ${rpm} run setblock ${at(MOTOR)} create:creative_motor[facing=up]{ScrollValue:${rpm}}`;
    }),
    `execute unless block ${at(MOTOR)} create:creative_motor run setblock ${at(MOTOR)} create:creative_motor[facing=up]{ScrollValue:256}`,
  ];
  f.draw_wall = Array.from({ length: VEIN_SLOTS }, (_, i) => [
    `execute if score #veins ga matches ${i + 1}.. run setblock ${WALL_X} ${Y} ${veinZ(i)} minecraft:iron_ore`,
    `execute unless score #veins ga matches ${i + 1}.. run setblock ${WALL_X} ${Y} ${veinZ(i)} minecraft:polished_deepslate`,
  ]);
  f.lock_dock = Array.from({ length: 26 }, (_, k) =>
    `execute unless data block ${at(DOCK)} Items[{Slot:${k + 1}b}] run item replace block ${at(DOCK)} container.${k + 1} with minecraft:barrier[minecraft:custom_name=${snbt({ text: t.locked })}]`);

  rounds.forEach((round, i) => {
    f[`round_${i + 1}`] = ['veins', 'rpm', 'bays', 'budget'].map((key) => `scoreboard players set #${key} ga ${round[key]}`);
  });
  f.start_round = [
    'scoreboard players set #phase ga 0',
    'scoreboard players set #spent ga 0',
    ...['veins', 'rpm', 'bays'].map((key) => `scoreboard players set #add_${key} ga 0`),
    ...rounds.map((_, i) => onRound(i, `function ga:round_${i + 1}`)),
    'scoreboard players set #record ga 0',
    'function ga:reset_flow',
    'function ga:place_motor',
    'function ga:draw_wall',
    'execute if score #built ga matches 1 run function ga:brief',
  ];
  f.reset_flow = [
    'scoreboard players set #delivered ga 0', 'scoreboard players set #step ga 0', 'scoreboard players set #tick ga 0',
    `data remove ${dockSlot}`, 'function ga:lock_dock',
  ];
  f.brief = [
    ...rounds.map((round, i) => onRound(i, tell({ text: t.round(i + 1, rounds.length), color: 'gold', bold: true }).replace('tellraw @a ', 'tellraw @a '))),
    ...rounds.map((round, i) => onRound(i, tell({ text: t.budget(round.budget), color: 'yellow' }))),
    tell(['', { text: `${t.vein} `, color: 'gray' }, sc('#veins'), { text: `  ${t.rpm} `, color: 'gray' }, sc('#rpm'), { text: `  ${t.bay} `, color: 'gray' }, sc('#bays')]),
    menu,
  ];
  const guard = [
    `execute if score #phase ga matches 1 run return run ${tell({ text: t.running, color: 'gray' })}`,
    `execute if score #phase ga matches 2 run return run ${tell({ text: t.afterShift, color: 'gray' })}`,
    `execute if score #spent ga >= #budget ga run return run ${tell({ text: t.noBudget, color: 'gray' })}`,
  ];
  const spent = tell(['', { text: t.spent, color: 'gray' }, { text: `${t.vein} +`, color: 'aqua' }, sc('#add_veins'),
    { text: `  ${t.rpm} ×2^`, color: 'aqua' }, sc('#add_rpm'), { text: `  ${t.bay} +`, color: 'aqua' }, sc('#add_bays')]);
  f.add_veins = [...guard, 'scoreboard players add #veins ga 1', 'scoreboard players add #add_veins ga 1', 'scoreboard players add #spent ga 1', 'function ga:draw_wall', spent];
  f.add_rpm = [...guard, 'scoreboard players operation #rpm ga += #rpm ga', 'scoreboard players add #add_rpm ga 1', 'scoreboard players add #spent ga 1', 'function ga:place_motor', spent];
  f.add_bays = [...guard, 'scoreboard players add #bays ga 1', 'scoreboard players add #add_bays ga 1', 'scoreboard players add #spent ga 1', spent];
  f.run = [
    `execute if score #phase ga matches 1 run return run ${tell({ text: t.running, color: 'gray' })}`,
    `execute if score #phase ga matches 2 run return run ${tell({ text: t.afterShift, color: 'gray' })}`,
    'function ga:reset_flow',
    'function ga:draw_wall',
    'scoreboard players set #phase ga 1',
    tell({ text: t.shiftStart, color: 'green' }),
    'playsound minecraft:block.bell.use master @a 0 -60 -9 1 1',
  ];
  // Every second, all the time: veins regrow and the dock unloads. Shift counting only while running.
  f.step = [
    'scoreboard players set #tick ga 0',
    Array.from({ length: VEIN_SLOTS }, (_, i) =>
      `execute if score #veins ga matches ${i + 1}.. if block ${WALL_X} ${Y} ${veinZ(i)} minecraft:air run setblock ${WALL_X} ${Y} ${veinZ(i)} minecraft:iron_ore`),
    'function ga:lock_dock',
    'scoreboard players set #stock ga 0',
    `execute if data ${dockSlot} store result score #stock ga run data get ${dockSlot}.count`,
    'scoreboard players operation #take ga = #bays ga',
    'scoreboard players operation #take ga < #stock ga',
    'scoreboard players operation #rest ga = #stock ga',
    'scoreboard players operation #rest ga -= #take ga',
    `execute if score #rest ga matches 1.. run execute store result ${dockSlot}.count int 1 run scoreboard players get #rest ga`,
    `execute if score #rest ga matches 0 run data remove ${dockSlot}`,
    'execute if score #phase ga matches 1 run scoreboard players operation #delivered ga += #take ga',
    'execute if score #phase ga matches 1 run scoreboard players add #step ga 1',
    'scoreboard players set #ore ga 0',
    Array.from({ length: VEIN_SLOTS }, (_, i) => `execute if block ${WALL_X} ${Y} ${veinZ(i)} minecraft:iron_ore run scoreboard players add #ore ga 1`),
    `execute if score #phase ga matches 1 run title @a actionbar ${JSON.stringify(['', t.actionbar[0], sc('#delivered'), t.actionbar[1], sc('#rest'), t.actionbar[2], sc('#ore')])}`,
    'execute if score #phase ga matches 1 if score #step ga >= #steps ga run function ga:end_shift',
  ];
  f.end_shift = [
    'scoreboard players set #phase ga 2',
    'scoreboard players operation #record ga > #delivered ga',
    'playsound minecraft:entity.player.levelup master @a 0 -60 -9 1 1',
    tell(['', { text: `${t.delivered}: `, color: 'white' }, { ...sc('#delivered'), color: 'gold', bold: true }, ` ${t.perMin}`,
      { text: `   ${t.record}: `, color: 'gray' }, sc('#record')]),
    'scoreboard players operation #half ga = #veins ga',
    'scoreboard players add #half ga 1',
    'scoreboard players operation #half ga /= #two ga',
    `execute if score #rest ga >= #full ga run tellraw @a ${JSON.stringify({ text: t.dockFull, color: 'red' })}`,
    `execute unless score #rest ga >= #full ga if score #ore ga >= #half ga run tellraw @a ${JSON.stringify({ text: t.wallFull, color: 'red' })}`,
    `execute unless score #rest ga >= #full ga unless score #ore ga >= #half ga run tellraw @a ${JSON.stringify({ text: t.wallEmpty, color: 'red' })}`,
    `execute if score #round ga < #rounds ga run tellraw @a ${JSON.stringify({ text: t.nextHint, color: 'light_purple' })}`,
    `execute if score #round ga >= #rounds ga run tellraw @a ${JSON.stringify({ text: t.done, color: 'light_purple' })}`,
    menu,
  ];
  f.load.push('scoreboard players set #two ga 2');
  f.retry = [
    'scoreboard players operation #keep ga = #record ga',
    'function ga:start_round',
    'scoreboard players operation #record ga = #keep ga',
  ];
  f.next = [
    `execute unless score #phase ga matches 2 run return run ${tell({ text: t.finishFirst, color: 'gray' })}`,
    `execute if score #round ga >= #rounds ga run return run ${tell({ text: t.done, color: 'gray' })}`,
    'scoreboard players add #round ga 1',
    'function ga:start_round',
  ];
  return f;
}
