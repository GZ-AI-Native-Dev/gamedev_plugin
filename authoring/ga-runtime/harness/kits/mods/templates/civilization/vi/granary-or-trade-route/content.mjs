// Granary or Trade Route: a Civilization VI gameplay script that reports, every few turns,
// which input (housing or food) holds the human player's capital back, against checkpoints.
import { createHash } from 'node:crypto';

const TEXT = {
  'zh-CN': { name: 'Game-Anything：粮仓还是商路', teaser: '首都卡在住房还是粮食？', report: '首都 {pop}/{housing} 住房，余粮 {food}',
    housing: '卡在住房：再多粮也长不快，需要住房（粮仓、水源、社区）。', food: '卡在粮食：住房还有空，需要更多粮食（农场、商路）。',
    target: '目标：第 {turn} 回合前首都人口达到 {need}', hit: '达成！首都人口 {pop}，目标 {need}', miss: '没赶上：首都人口 {pop}，目标 {need}。看看前几次报告里卡住的是哪一项。' },
  en: { name: 'Game-Anything: Granary or Trade Route', teaser: 'Is the capital short of housing or food?', report: 'Capital {pop}/{housing} housing, food surplus {food}',
    housing: 'Housing binds: more food will not speed growth; add housing (granary, water, neighbourhood).', food: 'Food binds: there is housing to spare; add food (farms, trade routes).',
    target: 'Goal: capital population {need} by turn {turn}', hit: 'Reached! Capital population {pop}, goal {need}', miss: 'Missed: capital population {pop}, goal {need}. Check which input the earlier reports named.' },
};

export function checkParams(params) {
  const problems = [];
  params.checkpoints.forEach((c, i) => {
    const prev = params.checkpoints[i - 1];
    if (prev && (c.turn <= prev.turn || c.population <= prev.population)) problems.push(`checkpoints[${i}] must come later and ask for more population`);
  });
  return problems;
}

const lua = (s) => JSON.stringify(s);
export const modGuid = (id) => {
  const h = createHash('sha256').update(`game-anything:${id}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

export function content(params, locale) {
  const t = TEXT[locale];
  const checkpoints = params.checkpoints.map((c) => `{ turn = ${c.turn}, need = ${c.population} }`).join(', ');
  const script = `-- Granary or Trade Route (Game-Anything). Gameplay context.
local Checkpoints = { ${checkpoints} }
local ReportEvery = ${params.reportEvery}
local Text = {
  report = ${lua(t.report)}, housing = ${lua(t.housing)}, food = ${lua(t.food)},
  target = ${lua(t.target)}, hit = ${lua(t.hit)}, miss = ${lua(t.miss)},
}

local function fill(text, values)
  return (text:gsub('{(%w+)}', function(key) return tostring(values[key] or '') end))
end

local function say(city, text)
  Game.AddWorldViewText(0, text, city:GetX(), city:GetY(), 0)
  print('[Game-Anything] ' .. text)
end

local function nextCheckpoint(turn)
  for _, checkpoint in ipairs(Checkpoints) do
    if checkpoint.turn >= turn then return checkpoint end
  end
  return nil
end

local function report(playerID, turn)
  local player = Players[playerID]
  local capital = player:GetCities():GetCapitalCity()
  if capital == nil then return end
  local growth = capital:GetGrowth()
  local values = {
    pop = capital:GetPopulation(),
    housing = math.floor(growth:GetHousing()),
    food = math.floor(growth:GetFoodSurplus() * 10) / 10,
    turn = turn,
  }
  local checkpoint = nextCheckpoint(turn)
  if checkpoint ~= nil then
    values.need = checkpoint.need
    values.turn = checkpoint.turn
    if checkpoint.turn == turn then
      if values.pop >= checkpoint.need then say(capital, fill(Text.hit, values)) else say(capital, fill(Text.miss, values)) end
      return
    end
  end
  say(capital, fill(Text.report, values))
  if values.pop >= values.housing - 1 then say(capital, Text.housing) else say(capital, Text.food) end
  if checkpoint ~= nil then say(capital, fill(Text.target, values)) end
end

local function onTurnBegin()
  local turn = Game.GetCurrentGameTurn()
  for _, playerID in ipairs(PlayerManager.GetAliveMajorIDs()) do
    if Players[playerID]:IsHuman() then
      local checkpoint = nextCheckpoint(turn)
      if turn % ReportEvery == 0 or (checkpoint ~= nil and checkpoint.turn == turn) then report(playerID, turn) end
    end
  end
end

Events.TurnBegin.Add(onTurnBegin)
`;
  const guid = modGuid('granary-or-trade-route');
  const modinfo = `<?xml version="1.0" encoding="utf-8"?>
<Mod id="${guid}" version="1">
  <Properties>
    <Name>${t.name}</Name>
    <Teaser>${t.teaser}</Teaser>
    <Description>${t.teaser}</Description>
    <Authors>Game-Anything</Authors>
    <AffectsSavedGames>1</AffectsSavedGames>
    <CompatibleVersions>2.0</CompatibleVersions>
  </Properties>
  <Dependencies>
    <Mod id="4873eb62-8ccc-4574-b784-dda455e74e68" title="Expansion: Gathering Storm"/>
  </Dependencies>
  <InGameActions>
    <AddGameplayScripts id="GameAnything_GrainOrRoute_Script">
      <File>GrainOrRoute.lua</File>
    </AddGameplayScripts>
  </InGameActions>
  <Files>
    <File>GrainOrRoute.lua</File>
  </Files>
</Mod>
`;
  return { 'GameAnythingGranaryOrTradeRoute.modinfo': modinfo, 'GrainOrRoute.lua': script };
}
