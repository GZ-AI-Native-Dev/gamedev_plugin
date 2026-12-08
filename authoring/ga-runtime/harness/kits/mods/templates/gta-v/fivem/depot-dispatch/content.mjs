// Depot Dispatch for FiveM: the server simulates a fleet (drivers, loading bays, drive time);
// the player is one of the drivers, queues for a bay in person and drives the van to a drop-off.
const DEPOT = [1196.1, -3253.3, 7.1];
const DROPS = [[-1037.6, -2738.0, 20.2], [140.1, -1078.3, 29.2], [-707.5, -914.4, 19.2], [1163.5, -323.6, 69.2], [-1222.5, -906.9, 12.3]];

const TEXT = {
  'zh-CN': {
    help: '按 ~INPUT_CONTEXT~ 在配送站装货', deliver: '按 ~INPUT_CONTEXT~ 交货', queued: (n) => `前面还有 ${n} 辆车在等装货位`,
    loading: '正在装货……', loaded: '装好了！导航已设好，开去送货点。', delivered: '已交货。回配送站接下一单。',
    shiftStart: '开班！', report: '本班报告', orders: '送达单数', bayWait: '平均装货等待（秒）', drive: '平均路上时间（秒）',
    bayLimit: '车都堵在装货位前：装货位是瓶颈。', driverLimit: '装货位常空着、车都在路上：司机是瓶颈。',
    budget: (b) => `预算：还能加 ${b} 处。/ga_dispatch addbay 或 /ga_dispatch adddriver，然后 /ga_dispatch run`,
    noBudget: '预算用完了。', running: '本班还在进行。', added: '已加：', round: (n, total) => `第 ${n}/${total} 班`, next: '/ga_dispatch next 进入下一班',
  },
  en: {
    help: 'Press ~INPUT_CONTEXT~ to load at the depot', deliver: 'Press ~INPUT_CONTEXT~ to deliver', queued: (n) => `${n} van(s) ahead of you for a bay`,
    loading: 'Loading…', loaded: 'Loaded! The waypoint is set; drive to the drop-off.', delivered: 'Delivered. Head back to the depot.',
    shiftStart: 'Shift started!', report: 'Shift report', orders: 'Orders delivered', bayWait: 'Average wait for a bay (s)', drive: 'Average time on the road (s)',
    bayLimit: 'Vans queue at the bays: loading is the limit.', driverLimit: 'Bays sit idle while vans are on the road: drivers are the limit.',
    budget: (b) => `Budget: ${b} more. /ga_dispatch addbay or /ga_dispatch adddriver, then /ga_dispatch run`,
    noBudget: 'Budget spent.', running: 'The shift is still running.', added: 'Added: ', round: (n, total) => `Shift ${n} of ${total}`, next: '/ga_dispatch next for the next shift',
  },
};

export function checkParams(params) {
  const problems = [];
  const limit = (r) => (r.drivers / (r.loadSeconds + r.driveSeconds) < r.bays / r.loadSeconds ? 'drivers' : 'bays');
  params.rounds.forEach((round, i) => {
    if (i > 0 && limit(round) === limit(params.rounds[i - 1])) problems.push(`rounds[${i}]: the limit must move between drivers and bays`);
  });
  return problems;
}

const lua = (value) => {
  if (Array.isArray(value)) return `{ ${value.map(lua).join(', ')} }`;
  if (value && typeof value === 'object') return `{ ${Object.entries(value).map(([k, v]) => `${k} = ${lua(v)}`).join(', ')} }`;
  if (typeof value === 'string') return JSON.stringify(value);
  return String(value);
};

export function content(params, locale) {
  const t = TEXT[locale];
  const strings = Object.fromEntries(Object.entries(t).filter(([, v]) => typeof v === 'string'));
  const config = `GAConfig = {}
GAConfig.Depot = ${lua(DEPOT)}
GAConfig.Drops = ${lua(DROPS)}
GAConfig.Rounds = ${lua(params.rounds)}
GAConfig.ShiftSeconds = ${params.shiftMinutes * 60}
GAConfig.Text = ${lua(strings)}
GAConfig.Queued = function(n) return ${JSON.stringify(t.queued(0)).replace('0', '" .. n .. "')} end
GAConfig.Budget = function(b) return ${JSON.stringify(t.budget(0)).replace('0', '" .. b .. "')} end
GAConfig.Round = function(n, total) return ${JSON.stringify(t.round(1, 9)).replace('1', '" .. n .. "').replace('9', '" .. total .. "')} end
`;
  const server = `-- Server: one shift at a time. Simulated drivers and the players share the loading bays.
local round, phase, spent = 1, 'plan', 0
local cfg = {}
local bays = {}      -- bay index -> busy until (os.time)
local queue = {}     -- FIFO of {kind='player', src=..., since=...} or {kind='bot', since=...}
local onRoad = {}    -- list of {due=..., kind=...}
local stats = { orders = 0, wait = 0, waits = 0, drive = 0, drives = 0, idleBay = 0, samples = 0 }
local endsAt = 0

local function say(target, text) TriggerClientEvent('chat:addMessage', target, { args = { 'Dispatch', text } }) end

local function startRound()
  cfg = {}
  for k, v in pairs(GAConfig.Rounds[round]) do cfg[k] = v end
  phase, spent, bays, queue, onRoad = 'plan', 0, {}, {}, {}
  say(-1, GAConfig.Round(round, #GAConfig.Rounds) .. ' · drivers ' .. cfg.drivers .. ' · bays ' .. cfg.bays)
  say(-1, GAConfig.Budget(cfg.budget))
end

local function freeBay(now)
  for i = 1, cfg.bays do if (bays[i] or 0) <= now then return i end end
  return nil
end

local function tick()
  if phase ~= 'run' then return end
  local now = os.time()
  -- simulated drivers coming back join the queue
  for i = #onRoad, 1, -1 do
    if onRoad[i].due <= now then
      stats.orders = stats.orders + 1
      table.remove(onRoad, i)
      table.insert(queue, { kind = 'bot', since = now })
    end
  end
  local idle = 0
  for i = 1, cfg.bays do if (bays[i] or 0) <= now then idle = idle + 1 end end
  stats.idleBay, stats.samples = stats.idleBay + idle, stats.samples + cfg.bays
  while #queue > 0 do
    local bay = freeBay(now)
    if not bay then break end
    local van = table.remove(queue, 1)
    bays[bay] = now + cfg.loadSeconds
    stats.wait, stats.waits = stats.wait + (now - van.since), stats.waits + 1
    if van.kind == 'bot' then
      local drive = cfg.driveSeconds + math.random(-10, 10)
      stats.drive, stats.drives = stats.drive + drive, stats.drives + 1
      table.insert(onRoad, { due = now + cfg.loadSeconds + drive })
    else
      TriggerClientEvent('ga:loading', van.src, cfg.loadSeconds, math.random(1, #GAConfig.Drops))
    end
  end
  for pos, van in ipairs(queue) do
    if van.kind == 'player' and van.told ~= pos - 1 then
      van.told = pos - 1
      TriggerClientEvent('ga:queued', van.src, pos - 1)
    end
  end
  if now >= endsAt then
    phase = 'done'
    local avgWait = stats.waits > 0 and math.floor(stats.wait / stats.waits) or 0
    local avgDrive = stats.drives > 0 and math.floor(stats.drive / stats.drives) or 0
    say(-1, GAConfig.Text.report .. ': ' .. GAConfig.Text.orders .. ' ' .. stats.orders .. ' · ' .. GAConfig.Text.bayWait .. ' ' .. avgWait .. ' · ' .. GAConfig.Text.drive .. ' ' .. avgDrive)
    if stats.idleBay * 4 < stats.samples then say(-1, GAConfig.Text.bayLimit) else say(-1, GAConfig.Text.driverLimit) end
    say(-1, GAConfig.Text.next)
  end
end

CreateThread(function()
  Wait(1000)
  startRound()
  while true do Wait(1000) tick() end
end)

RegisterNetEvent('ga:requestLoad', function()
  local src = source
  if phase ~= 'run' then say(src, GAConfig.Text.running) return end
  table.insert(queue, { kind = 'player', src = src, since = os.time() })
end)

RegisterNetEvent('ga:delivered', function(seconds)
  if phase ~= 'run' then return end
  stats.orders = stats.orders + 1
  stats.drive, stats.drives = stats.drive + (tonumber(seconds) or 0), stats.drives + 1
end)

RegisterCommand('ga_dispatch', function(src, args)
  local action = args[1] or 'status'
  if action == 'run' then
    if phase == 'run' then say(src, GAConfig.Text.running) return end
    stats = { orders = 0, wait = 0, waits = 0, drive = 0, drives = 0, idleBay = 0, samples = 0 }
    bays, queue, onRoad, phase, endsAt = {}, {}, {}, 'run', os.time() + GAConfig.ShiftSeconds
    for i = 1, cfg.drivers do table.insert(queue, { kind = 'bot', since = os.time() }) end
    say(-1, GAConfig.Text.shiftStart)
  elseif action == 'addbay' or action == 'adddriver' then
    if phase ~= 'plan' then say(src, GAConfig.Text.running) return end
    if spent >= cfg.budget then say(src, GAConfig.Text.noBudget) return end
    spent = spent + 1
    if action == 'addbay' then cfg.bays = cfg.bays + 1 else cfg.drivers = cfg.drivers + 1 end
    say(-1, GAConfig.Text.added .. 'drivers ' .. cfg.drivers .. ' · bays ' .. cfg.bays)
  elseif action == 'redo' then
    startRound()
  elseif action == 'next' then
    if phase ~= 'done' then say(src, GAConfig.Text.running) return end
    if round < #GAConfig.Rounds then round = round + 1 end
    startRound()
  else
    say(src, GAConfig.Round(round, #GAConfig.Rounds) .. ' · drivers ' .. cfg.drivers .. ' · bays ' .. cfg.bays .. ' · ' .. phase)
  end
end, false)
`;
  const client = `-- Client: depot marker, loading, van, waypoint and drop-off.
local state, drop, van, leftAt = 'idle', nil, nil, 0

local function notify(text)
  BeginTextCommandThefeedPost('STRING')
  AddTextComponentSubstringPlayerName(text)
  EndTextCommandThefeedPostTicker(false, true)
end

local function help(text)
  BeginTextCommandDisplayHelp('STRING')
  AddTextComponentSubstringPlayerName(text)
  EndTextCommandDisplayHelp(0, false, true, -1)
end

local function spawnVan()
  local model = joaat('boxville2')
  RequestModel(model)
  while not HasModelLoaded(model) do Wait(50) end
  local x, y, z = table.unpack(GAConfig.Depot)
  if van and DoesEntityExist(van) then DeleteEntity(van) end
  van = CreateVehicle(model, x + 4.0, y, z, 0.0, true, false)
  SetPedIntoVehicle(PlayerPedId(), van, -1)
  SetModelAsNoLongerNeeded(model)
end

RegisterNetEvent('ga:queued', function(ahead) notify(GAConfig.Queued(ahead)) end)

RegisterNetEvent('ga:loading', function(seconds, dropIndex)
  state = 'loading'
  notify(GAConfig.Text.loading)
  CreateThread(function()
    Wait(seconds * 1000)
    drop = GAConfig.Drops[dropIndex]
    spawnVan()
    SetNewWaypoint(drop[1], drop[2])
    leftAt = GetGameTimer()
    state = 'driving'
    notify(GAConfig.Text.loaded)
  end)
end)

CreateThread(function()
  local blip = AddBlipForCoord(GAConfig.Depot[1], GAConfig.Depot[2], GAConfig.Depot[3])
  SetBlipSprite(blip, 478)
  while true do
    Wait(0)
    local pos = GetEntityCoords(PlayerPedId())
    local dx, dy, dz = table.unpack(GAConfig.Depot)
    DrawMarker(1, dx, dy, dz - 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 4.0, 4.0, 1.0, 180, 67, 43, 150, false, false, 2, false, nil, nil, false)
    if state == 'idle' and #(pos - vector3(dx, dy, dz)) < 4.0 then
      help(GAConfig.Text.help)
      if IsControlJustPressed(0, 51) then state = 'queued' TriggerServerEvent('ga:requestLoad') end
    elseif state == 'driving' and drop then
      DrawMarker(1, drop[1], drop[2], drop[3] - 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 4.0, 4.0, 1.0, 47, 90, 72, 150, false, false, 2, false, nil, nil, false)
      if #(pos - vector3(drop[1], drop[2], drop[3])) < 5.0 then
        help(GAConfig.Text.deliver)
        if IsControlJustPressed(0, 51) then
          TriggerServerEvent('ga:delivered', math.floor((GetGameTimer() - leftAt) / 1000))
          state, drop = 'idle', nil
          notify(GAConfig.Text.delivered)
        end
      end
    end
  end
end)
`;
  return {
    'fxmanifest.lua': `fx_version 'cerulean'
game 'gta5'
lua54 'yes'
author 'Game-Anything'
description 'Depot Dispatch: drivers or loading bays?'
version '1.0.0'
shared_script 'config.lua'
server_script 'server.lua'
client_script 'client.lua'
`,
    'config.lua': config, 'server.lua': server, 'client.lua': client,
  };
}
