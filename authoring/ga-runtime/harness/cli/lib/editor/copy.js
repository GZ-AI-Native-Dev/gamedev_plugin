const copy = {
  editor: ['Level editor', '关卡编辑器'], language: ['Language', '语言'],
  opening: ['Opening workspace…', '正在打开工作区…'], documents: ['Files', '文件'],
  levelPlan: ['Level plan', '关卡计划'], playableLevels: ['Playable levels', '可玩关卡'],
  levelSettings: ['Level settings', '关卡设置'], level: ['Level', '关卡'],
  worldTitle: ['Game preview', '游戏预览'], frameTitle: ['Running game', '游戏画面'],
  play: ['Play', '试玩'], place: ['Place', '放置'], reload: ['Reload game', '重新载入'],
  gameLoading: ['Loading game…', '正在载入游戏…'], connecting: ['Connecting to game preview…', '正在连接游戏预览…'],
  pickGame: ['Pick a destination in the game.', '在游戏画面中选择目的地。'],
  noPick: ['You can play this build here.', '可以在此试玩当前版本。'],
  selectPlaceable: ['Select a tile or character to move it in the game.', '选择一个地块或角色，即可在游戏中移动它。'],
  choosePlace: ['Choose Place to move the selected item.', '点击「放置」移动所选对象。'],
  terrainMap: ['Terrain map', '地形图'],
  terrainHint: ['Pick a square to move the selected tile.', '选择一个格子来移动所选地块。'],
  difficulty: ['Difficulty', '难度'], measure: ['Measure draft', '测量草稿'],
  checking: ['Checking draft…', '正在检查草稿…'], valid: ['Ready', '检查通过'],
  draft: ['Unsaved changes', '有未保存的更改'], saved: ['Saved on disk', '已保存到本地'],
  table: ['Table', '内容表'], record: ['Record', '条目'], document: ['File', '文件'],
  add: ['Add', '添加'], duplicate: ['Duplicate', '复制'], remove: ['Remove', '移除'],
  earlier: ['Move earlier', '向前移动'], later: ['Move later', '向后移动'],
  json: ['Edit JSON', '编辑 JSON'], validation: ['Check results', '检查结果'],
  close: ['Close', '关闭'], save: ['Save file', '保存文件'], saving: ['Saving…', '正在保存…'],
  review: ['Review changes', '查看更改'], reviewFile: ['Review {file}', '查看 {file} 的更改'],
  validJson: ['Check the quotes, commas and brackets.', '请检查引号、逗号和括号。'],
  band: ['Band {n}', '{n} 级'], turn: ['Turn {n}', '第 {n} 回合'], beat: ['Beat {n}', '第 {n} 段'],
  measuredPressure: ['Measured pressure', '实测压力'], measuredMortality: ['Measured loss rate', '实测失败率'],
  running: ['Measuring difficulty in the game…', '正在游戏中测量难度…'],
  remeasure: ['The draft changed. Measure again to update the curve.', '草稿已变更，请重新测量以更新曲线。'],
  plannedHint: ['Edit the bands, then measure to compare them with replay results.', '修改难度后，可以用实测结果对比预设难度。'],
  noPoints: ['No difficulty points', '没有难度记录'], planned: ['Planned band', '预设难度'],
  noReplays: ['No replay measurements', '暂无实测数据'], entries: ['{n} entries', '{n} 次试玩'],
  unmeasured: ['Unmeasured', '未测量'], pass: ['PASS', '通过'], fail: ['FAIL', '未通过'],
  notRun: ['NOT_RUN', '未运行'],
  details: ['Technical details', '技术详情'],
  levelMap: ['Route map', '路线图'], levels: ['Levels', '关卡'], beats: ['Beats', '关卡段落'],
  checkpoints: ['Campaign checkpoints', '战役检查点'],
  placePoint: ['Place point', '放置点位'], movePoint: ['Move point', '移动点位'],
  connect: ['Connect path', '连接路线'], removePoint: ['Remove point', '移除点位'],
  cancel: ['Cancel', '取消'], asStart: ['Set as start', '设为起点'], asGoal: ['Set as goal', '设为终点'],
  start: ['Start', '起点'], goal: ['Goal', '目标'], finish: ['Finish', '终点'],
  test: ['Test draft', '试玩草稿'], draftWait: ['Loading draft in the game…', '正在游戏中载入草稿…'],
  draftReady: ['Playing your draft', '正在试玩草稿'], draftTimeout: ['The game did not load the draft. Reload the game and try again.', '游戏未载入草稿。请重新载入游戏后再试。'],
  staleDraft: ['The draft changed. Test it again to see your edits.', '草稿有新改动，请重新试玩以查看。'],
  draftUnavailable: ['This game opens the saved build. To test edits, save and rebuild it first.', '当前预览运行已保存的版本。试玩改动前请先保存并重新构建。'],
  fixDraft: ['Fix the issues before testing the draft.', '请修正检查结果中的问题，再试玩草稿。'],
  seeIssues: ['See issues', '查看问题'],
  testError: ['Could not open the draft.', '无法打开草稿。'],
  mapEmpty: ['Place a point to start the route.', '先放一个点位，开始绘制路线。'],
  mapHint: ['Select a point to move it or connect a path.', '选择一个点位，即可移动或连接路线。'],
  pointSelected: ['{id} selected.', '已选中 {id}。'],
  clickEmpty: ['Choose an empty square for the new point.', '选择一个空格放置新点位。'],
  moveTo: ['Choose an empty square for {id}.', '选择一个空格来移动 {id}。'],
  connectTo: ['Choose where players can go from {id}.', '选择玩家可从 {id} 前往的点位。'],
  square: ['Column {x}, row {y}', '第 {x} 列，第 {y} 行'],
  path: ['{from} → {to}', '{from} → {to}'], deletePath: ['Remove path {path}', '移除路线 {path}'],
  paths: ['Paths', '路线'],
  missingRoute: ['Choose a start and a finish.', '请选择起点与终点。'],
  route: ['{start} → {goal}', '{start} → {goal}'],
  ideasHint: ['One idea per line', '每行写一个要点'],
  stale: ['File changed on disk. Reload before editing or saving.', '磁盘上的文件已更新。请刷新页面后再修改或保存。'],
  changedSave: ['File changed during save. Reload before retrying.', '保存时磁盘上的文件已更新。请刷新页面后再试。'],
  saveBusy: ['Another save is in progress. Try again.', '正在保存另一次更改，请稍后重试。'],
  measureBusy: ['A difficulty run is already in progress', '正在测量难度，请稍候。'],
  fixMeasure: ['Fix level validation errors before measuring difficulty', '请先修正关卡计划中的问题，再测量难度。'],
  missing: ['File is missing', '找不到此文件。'],
  openingBand: ['The opening beat must be teach with difficulty 1 or 2', '请把第一段设为安全开场，难度为 1 或 2。'],
  checkpointsOrder: ['Campaign checkpoints must start at turn 0 and increase strictly', '请从第 0 回合开始设置战役检查点，之后的回合数须逐个增加。'],
  checkpointsBands: ['Final campaign checkpoint must be at least two difficulty bands above the opening', '请把最后一个检查点设为至少比开场高两级。'],
  chooseLevel: ['Choose a level from the playable level file.', '请从可玩关卡文件中选择一关。'],
  legacyCheck: ['Check the value or link in this field.', '请检查这个字段的值或关联条目。'],
  workspaceError: ['Could not open the workspace.', '无法打开工作区。'],
  saveError: ['Could not save the file.', '无法保存文件。'],
};

const fields = {
  id: ['ID', 'ID'], kind: ['Type', '类型'], titleKey: ['Name translation key', '名称翻译键'],
  goalKey: ['Goal translation key', '目标翻译键'], intendedDifficulty: ['Difficulty band', '难度等级'],
  newConcepts: ['New ideas', '新要点'], optional: ['Optional challenge', '可选挑战'], rules: ['Rules used', '使用的规则'],
  minutes: ['Minutes', '时长（分钟）'], turn: ['Turn', '回合'], terrainTiles: ['Terrain tiles', '地块'],
  civilizations: ['Civilizations', '文明'], regions: ['Regions', '地区'], techs: ['Technologies', '技术'],
  units: ['Units', '单位'], districts: ['Districts', '城区'], eras: ['Eras', '时代'],
  victoryConditions: ['Victory conditions', '胜利条件'], zones: ['Zones', '区域'], services: ['Services', '服务'],
  hazards: ['Hazards', '灾害'], policies: ['Policies', '政策'], quests: ['Quests', '任务'], npcs: ['Characters', '角色'],
  dialogue: ['Dialogue', '对话'], items: ['Items', '物品'], parts: ['Parts', '零件'], contracts: ['Contracts', '订单'],
  products: ['Products', '商品'], demandCurves: ['Demand curves', '需求曲线'], staff: ['Staff', '员工'],
  x: ['X', '横坐标'], y: ['Y', '纵坐标'], source: ['Source', '来源'], knowledgeTag: ['Rule ID', '规则 ID'],
  nameKey: ['Name translation key', '名称翻译键'], descriptionKey: ['Description translation key', '说明翻译键'],
  neighbors: ['Neighbors', '相邻地点'], requires: ['Requirements', '前置条件'], buildable: ['Buildable', '可建造'],
  tiles: ['Tiles', '地块'], terrain: ['Terrain', '地形'], rangeTiles: ['Range in tiles', '覆盖格数'],
  cost: ['Cost', '花费'], mitigation: ['Mitigation', '缓解效果'], region: ['Region', '地区'],
  teach: ['Safe introduction', '安全开场'], practise: ['Practice', '练习'], pressureKind: ['Pressure', '加压'],
  twist: ['Twist', '变招'], rest: ['Breather', '休整'], climax: ['Finale', '高潮'],
};

export let language = new URLSearchParams(location.search).get('lang') === 'zh-CN' ? 'zh-CN' : 'en';
export function setLanguage(next) { language = next === 'zh-CN' ? 'zh-CN' : 'en'; }
export function t(key, values = {}) {
  const pair = copy[key] ?? fields[key];
  return (pair?.[language === 'zh-CN' ? 1 : 0] ?? key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()))
    .replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
}

export function localize() {
  document.documentElement.lang = language;
  document.title = t('editor') + ' · Game-Anything';
  for (const node of document.querySelectorAll('[data-copy]')) node.textContent = t(node.dataset.copy);
  for (const node of document.querySelectorAll('[data-aria]')) node.setAttribute('aria-label', t(node.dataset.aria));
  document.getElementById('world').title = t('frameTitle');
  document.getElementById('language').value = language;
}

export function message(value) {
  const entry = Object.entries(copy).find(([, [en]]) => value === en);
  if (entry) return t(entry[0]);
  if (language !== 'zh-CN' || /[\u3400-\u9fff]/.test(value)) return value;
  const link = /^(.+) references unknown (\w+) ID (.+)$/.exec(value);
  if (link) return `${link[1]} 指向不存在的条目 ${link[3]}（${t(link[2])}）。请选择已有条目。`;
  const required = /^(.+) is required$/.exec(value);
  if (required) return `请填写 ${required[1]}。`;
  const bound = /^(.+) must be ([≤≥]) (.+)$/.exec(value);
  if (bound) return `请将 ${bound[1]} 设为${bound[2] === '≤' ? '至多' : '至少'} ${bound[3]}。`;
  const dependency = /^(.+) appears before its dependency (.+)$/.exec(value);
  if (dependency) return `请在用到 ${dependency[1]} 之前先安排 ${dependency[2]}。`;
  const concepts = /^(.+) introduces more than two concepts$/.exec(value);
  if (concepts) return `请在 ${concepts[1]} 中最多引入两个新要点。`;
  const tone = /^(.+) is first met in a (test|twist|climax) beat$/.exec(value);
  if (tone) return `请在进入${t(tone[2] === 'test' ? 'pressureKind' : tone[2])}段之前让玩家接触 ${tone[1]}。`;
  const unreachable = /^(.+) is unreachable/.exec(value);
  if (unreachable) return `游玩时无法到达 ${unreachable[1]}。请检查路线或前置条件。`;
  const dominated = /^(.+) is dominated by (.+)$/.exec(value);
  if (dominated) return `${dominated[1]} 的效果比 ${dominated[2]} 差，花费却没有更少。请检查取舍。`;
  return null;
}
