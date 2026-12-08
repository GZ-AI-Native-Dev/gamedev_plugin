import { createContext, runInContext } from 'node:vm';
import { chooseAction } from './_shared/policy.mjs';

const json = (value) => JSON.stringify(value, null, 2) + '\n';
const document = (title, sections) => '# ' + title + '\n\n' +
  Object.entries(sections).map(([heading, body]) => '## ' + heading + '\n\n' + body + '\n').join('\n');

const craft = {
  'room-management': {
    actor: 'The shift lead works the counter, each waiting guest holds a ticket, and the next arrival steps forward after a completed order.',
    premise: 'A small shop has to serve its street before the day ends. Three stations share time and every waiting customer has a particular order.',
    screen: 'The cutaway shows the street-facing back wall above the customer line and three working surfaces in front, with the active ticket hanging from the counter.',
    loop: 'Read the two steps on the ticket, operate them in order, hand over the parcel and check the next customer before the shift clock runs out.',
    pressure: 'The late rush supplies fewer spare work units. The queue draws from every available recipe, so different station pairs can appear back to back.',
    penalty: 'Starting at the wrong station leaves the ticket untouched and uses precious service time. Remaining customers leave at closing when their ticket cannot be completed.',
    ceremony: 'A parcel lifts toward the served guest, the station flashes, the next ticket becomes current and the closing receipt counts the completed and missed orders.',
    camera: 'Slanted cutaway with windows and back shelves above a queue, separate work surfaces at the front, and large station controls projected just under each tool.',
    nearby: 'Keep the three workstations distinct in the cutaway. Stage the queue behind the counter so the active ticket and the customer holding it are easy to match.',
    moves: 'Operate each of the three stations and wait when testing the schedule. Correct actions advance the ticket by one step, and the second completes it.',
    key: 'management', frame: 'counter',
    description: {
      'Stock and flow': 'The active ticket controls which station does work. Good service advances the queue, mistakes drain the clock, and a new rush refreshes the tickets.',
      'Policy comparisons': 'The informed route works the visible two-step ticket. Waiting tests closing pressure. The wrong-station run spends time on work the active ticket cannot use.',
      'Distress and recovery': 'Read the current ticket after a mistake and serve whatever the remaining clock allows. At the end, inspect both the shortfall and the cause.',
    },
  },
  'card-roguelite': {
    actor: 'One scout reads the terrain, the rope handler answers the threat, and the lookout waits behind with a lantern and a view of the retreat.',
    premise: 'A small crew crosses a hazardous route before dark. Every stop asks which tool counters the announced threat and whether to risk the shortcut.',
    screen: 'The crew stands on the left of the ridge field facing the visible hazard. The lower stage presents the hand, available energy, draw pile and discard pile.',
    loop: 'Choose a tool from the hand, resolve the visible intent, then pick a reward and choose which trail to enter at the next stop.',
    pressure: 'Later hazards take more hits. The shortcut increases their strength and can punish an expensive wrong card, while a successful detour earns a trophy.',
    penalty: 'A mismatch can cost crew health, and a full-energy mismatch on a dangerous branch can leave the crew without its reserve. Retreat loses the stop.',
    ceremony: 'The crew surges forward, the hazard clears, and the reward tray opens. The next route shows a fork and the cleared portion of the trail.',
    camera: 'A side-on ridge with staggered silhouettes, the incoming hazard opposite the crew, and a separate map composition for the fork between encounters.',
    nearby: 'Give the ridge the full scene. Keep the hazard cue in front of the crew and mark the cleared trail clearly when the route opens.',
    moves: 'Play one tool against the current intent, pass when exploring failure, choose one of two draft rewards, or enter either visible trail branch.',
    key: 'run', frame: 'ridge',
    description: {
      'Run and reset': 'A run starts with the fixed first hazard. Each stop resolves an encounter, offers a reward after a clear, and opens the next route.',
      'Generation and fairness': 'Seeds select private intent sequences and encounter parameters. The first encounter stays fixed, and the active intent and available tool cards are visible before play.',
      'Carryover and run variety': 'Crew condition resets at each new encounter. Drafted tools and relics persist through the run. A fresh run resets every reward.',
    },
  },
  'builder-sandbox': {
    actor: 'The installation crew assembles the route, a stock keeper checks supplies, and the attendant at the far end waits for a successful test.',
    premise: 'A crew has a string of sites to open. Each job needs a connection to the far side that survives testing with the available supplies.',
    screen: 'The gully, slopes, trees and benches fill the world. Work guides sit over the terrain during placement and disappear when the crew runs the installation.',
    loop: 'Inspect the next joins, choose the light or reinforced piece, check remaining supplies, undo a mistake if useful and run the completed route.',
    pressure: 'Later boards put reinforced stretches on the convenient line. Going around them can save supplies, but joints can only move one row between columns.',
    penalty: 'A short route, too many weak joins or a route over the supply budget all fail testing. A rushed crew can also run out of moves.',
    ceremony: 'The guides fall away and the installation visibly runs. Moving traffic, water or light identifies the active world change before the next site opens.',
    camera: 'Layered wide view over a main corridor with raised foreground trees, props and a crew whose silhouettes stay separate from the route controls.',
    nearby: 'Frame the built route with trees and workers. Keep the joining points in the open so each installed piece and the test result are easy to see.',
    moves: 'Choose a legal row and piece for the next join. Undo the latest piece, test the present route, or advance from the test result.',
    key: 'routing', frame: 'park',
    description: {
      'Placement and flow': 'The path starts at the left endpoint. Each piece occupies the next column and must join a neighbor within one row before it can continue.',
      'Bottlenecks and alternatives': 'The red stretches on the active board restrict weak material. Compare reinforced cost against a legal detour before setting the next piece.',
      'Route checks': 'The test grades continuity, tolerance for weak stretches and total cost, in that order. A successful test animates the result in the world.',
    },
  },
};

function measure(config, rules, kernel) {
  const context = createContext({ window: {} });
  runInContext(kernel + '\n' + rules, context);
  const def = context.window.GAME_RULES;
  const machine = context.window.GAKernel(def);
  const game = machine.api;
  function run(seed, policy) {
    game.reset(seed);
    let route;
    const opening = def.observe(machine.S);
    while (game.status() === 'playing') {
      const legal = game.legalActions();
      const observation = def.observe(machine.S);
      let id = chooseAction(config, { observation, legal });
      if (policy === 'idle') id = 'wait';
      if (policy === 'wrong-station') id = legal.find((action) => !action.idle && action.id !== id)?.id ?? id;
      if (policy === 'detour' && id === 'place-1-1' && !observation.path.length &&
          legal.some(({ id }) => id === 'place-2-0')) id = 'place-2-0';
      if (!game.step(id)) throw new Error('Production replay rejected ' + id);
      if (config.family === 'builder-sandbox' && !route && machine.S.lastGrade.stars &&
          (policy !== 'detour' || machine.S.lastGrade.path.some(({ row }) => row !== 1))) {
        route = { round: machine.S.round, path: machine.S.lastGrade.path.map(({ row, kind }, col) => 'span-' + col + '-row-' + row + '-' + kind),
          throughput: machine.S.lastGrade.length };
      }
    }
    const { good, turn } = game.state();
    return { outcome: game.status(), good, turn, route, opening };
  }
  return run;
}

function frames(data) {
  const palettes = [
    ['#283a38', '#f2d9ae', '#8e463c', '#526f60'],
    ['#2e2944', '#dbc1a2', '#b7533b', '#68709c'],
    ['#334b4a', '#e5eadd', '#417781', '#77916d'],
  ];
  const world = {
    counter: '<path d="M91 94h441v111l-70 62H47v-94z" fill="P3"/><path d="M91 94h441v63H91z" fill="P1"/><path d="M69 196l70-16h109l-28 53H61zM236 201l65-22h109l-20 54H221zM396 203l71-23h77l-15 53H383z" fill="P2"/>',
    ridge: '<path d="M0 220l115-102 48 27 125-96 104 101 87-46 123 91v74H0z" fill="P3"/><path d="M0 229l127-54 177 20 183-35 113 60v68H0z" fill="P2"/><path d="M0 261h600v39H0z" fill="P0"/>',
    park: '<path d="M0 120l97 41 105-38 99 31 128-22 171 26v142H0z" fill="P3"/><path d="M-10 256l195-67 165 30 260-46" stroke="P1" stroke-width="27" fill="none"/><path d="M76 232l143-42 118 24 169-43" stroke="P2" stroke-width="5" fill="none"/>',
  }[data.frame];
  return palettes.map((palette, i) => {
    const xml = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 300"><path d="M0 0h600v300H0z" fill="P1"/>' +
      '<path d="M28 25h164v11H28zM28 43h118v6H28zM459 25h113v17H459z" fill="P0"/>' + world +
      '<path d="M127 126h12v37h-12zM144 139h13v33h-13zM172 128h15v40h-15z" fill="P0"/>' +
      '<path d="M82 263h79v15H82zM259 263h79v15h-79zM436 263h79v15h-79z" fill="P1" stroke="P0"/></svg>';
    return [`design/frames/${i + 1}.svg`, xml.replace(/P([0-3])/g, (_, index) => palette[index]) + '\n', palette.join(' / ')];
  });
}

export function productionFiles({ config, manifest, theme, levels, knowledge, rules, kernel }) {
  const data = craft[config.family];
  const { title } = manifest;
  const run = measure(config, rules, kernel);
  const docs = {
    'design/concept.md': {
      Pitch: data.premise, 'Core fantasy': data.loop, 'The screen': data.screen, 'Staging decisions': data.nearby,
      'KEEP IF': 'The player can explain a successful decision by pointing to what changed in the world.',
      'KILL IF': 'The best move can be played without looking at the current world.',
    },
    'design/prd.md': {
      'Audience and outcome': `Players who enjoy hands-on ${theme.world} decisions can replay a deterministic session and improve on the next attempt.`,
      'Scope and platform': `The standalone package contains ${config.rounds} rounds, two complete locales, touch and mouse controls, and seeded replay in a normal desktop or mobile browser.`,
      'Requirements and acceptance': 'Check the frozen opening action, clear the actual run through the visible controls, inspect both endings and have a newcomer attempt both localizations.',
      'Risks and constraints': data.penalty,
      'Full game and slice': `The slice starts with the fixed opening, trains one move in context and ends after short rounds. The full ${config.rounds}-round session introduces later pressure and a closing result.`,
    },
    'design/design.md': {
      'Knowledge → mechanic table': knowledge.rules.map(({ id, statement, misconception }) => `- ${id} · ${statement} ${misconception}`).join('\n') + '\n\n' + data.penalty,
      'Core loop': data.loop, 'First minute': data.moves, Beats: data.pressure, 'Win, lose, and recovery': data.penalty,
      'Progress heuristic': 'Track cleared work against the target and award intermediate progress for changes that bring the current job closer.',
      'Knowledge tags': 'Tag the action according to its live relation to the present object and use paired seeded runs to measure removal.',
      Scope: 'The browser and headless routes run the same rules and work counts.',
      'Pillars and camera': data.camera, 'Content and progression': data.pressure,
      'Agent environment': 'The verifier measures cleared work at the terminal state. Three difficulty tiers use held-out seed ranges. Future encounters and generator state stay private.',
    },
    'design/narrative.md': {
      'Premise, role, stakes': data.premise, 'World laws': data.penalty,
      Cast: data.actor + ' The speech lines stay brief and sit beside the person who is actually speaking. Each reaction follows a world event.',
      Environment: data.screen,
    },
    'design/systems.md': {
      'Rules and transitions': data.loop, 'Balance and economy': data.pressure, 'Edge cases': data.penalty,
      'Tuning and proof': 'Check seeded runs for successful, missed and stalled play, compare the decision tags, and inspect the actual result rendered in world.',
    },
    'design/art.md': {
      Identity: data.screen, 'Camera and silhouettes': data.camera,
      'Lighting and palette': 'Draw the world from semantic colors. Use restrained highlights near important objects and a stronger hue when the rules report a failure.',
      'Style choice': 'The working composition assigns the largest plane to the world. Site shapes and character poses stay legible when pack palette and type change.',
      'Asset pipeline': 'The world uses reproducible canvas drawing and the browser interface uses the current component kit. Record any imported pack asset under its license.',
    },
    'design/audio.md': {
      Direction: 'Play a compact response at the work itself, reserving the longest figure for the final cleared shift.',
      'Event table': 'A successful ordinary action plays a two-note rising cue, an unsuccessful action plays a falling cue, and a completed run uses four rising notes.',
      Mix: 'A short gain envelope gives each oscillator a clear attack and a soft release.',
      'Controls and accessibility': 'Sound starts muted. The top bar toggles sound and all important events also register visibly.',
    },
    'design/flow.md': {
      'Screens and states': data.screen, 'First minute script': data.moves,
      'HUD spec': 'Show the goal, current round, cleared work and the target. Put world-specific warnings beside the decision.',
      'Action catalogue': data.moves, 'Feel spec': data.ceremony,
      Accessibility: 'Respect reduced motion and provide a localized button for every browser action, including on mobile.',
      'DOM contract': 'Mark the world stage, all actual action controls, active goal, feedback, and the measured loss cause.',
    },
    'design/production.md': {
      Graybox: 'Replay the default seed through the browser and compare its state to the same headless action trace.',
      'Vertical slice': data.screen + ' Test the opening and the first resolved order, hazard or site with someone seeing it for the first time.',
      'Content complete': data.pressure, Polish: data.ceremony,
      'Content pipeline': 'Maintain theme copy and rules data separately. Rebuild the browser data, replay a win and a loss, and test the default and each authored theme.',
    },
    'design/playtest.md': {
      'Test focus': 'Can a first-time player read the next world action and recognize what improved after they took it?',
      'Sessions and tasks': 'Play the first round, attempt a shortcut under pressure, reach a terminal result, and try another seeded run without a walkthrough.',
      'Measures and evidence': 'Record purposeful opening time, real active play time, visible error recovery, which choices were understood, and voluntary replay.',
      'Severity and retest': 'A blocked run or a loss without an understandable cause takes priority. Repeat the original inputs after fixing it.',
    },
    [`design/${data.key}.md`]: data.description,
  };
  for (const level of levels) docs[`design/levels/${level.id}.md`] = {
    Goal: level.id === 'opening' ? 'Perform the first highlighted world action and read what has changed.' : manifest.knowledgeGoal,
    Layout: data.screen, 'New idea': level.id === 'opening' ? knowledge.rules[0].statement : data.pressure,
    Difficulty: data.pressure, Ceremony: data.ceremony, Misconception: data.penalty,
  };
  const options = frames(data);
  const output = {
    ...Object.fromEntries(Object.entries(docs).map(([file, sections]) => [file, document(title, sections)])),
    'design/references.md': '# Visual references\n\n' + data.nearby + '\n',
    ...Object.fromEntries(options.map(([file, svg]) => [file, svg])),
    'design/style-frames.json': json(options.map(([file, , palette], i) => ({
      id: ['working', 'high-contrast', 'cool-light'][i], file, palette, camera: data.camera,
      stylisation: ['Warm print composition sketch', 'High-contrast composition sketch', 'Cool daylight composition sketch'][i],
      conceit: data.premise, status: i ? 'alternative' : 'selected',
    }))),
    'design/balance.json': json([
      { id: 'completed', min: 0, start: config.targets[0], max: config.targets[2], unit: 'successful work', target: 'Clear the current tier goal.' },
      { id: 'round', min: 0, start: 1, max: config.rounds, unit: 'rounds', target: 'Finish the currently authored route.' },
    ]),
    'design/assets.json': json([['world', data.camera], ['crew', data.actor], ['work', data.ceremony]].map(([id, purpose]) => ({
      id, purpose, size: 'Scales against the current viewport', states: ['opening', 'working', 'result'],
      animations: ['idle', 'action', 'settle'], source: 'code', recipe: 'Canvas geometry in game/scene.js.',
      costMinutes: 0, placement: 'World stage', costMinorUnits: 0, currency: 'USD',
    }))),
    'design/audio-events.json': json([['good', 'Accepted move resolved well', 212], ['miss', 'Move lost time or value', 212], ['won', 'Terminal success', 316]]
      .map(([id, trigger, lengthMs]) => ({ id, trigger, lengthMs, bus: 'world', source: 'Synthesized oscillator in game/sound.js', priority: 1, visualEquivalent: data.ceremony }))),
  };
  if (config.family === 'room-management') output['design/economy-runs.json'] = json(
    [[1, 'informed', 'baseline'], [11, 'wrong-station', 'misconception'], [17, 'idle', 'stress']]
      .map(([seed, policy, scenario]) => {
        const r = run(seed, policy);
        return { seed, policy, scenario, turns: r.turn, outcome: r.outcome, metric: 'orders served', value: r.good };
      }));
  if (config.family === 'card-roguelite') {
    const gear = [
      { id: 'impact-relic', weight: 1, effect: 'impact', power: 1 },
      { id: 'condition-relic', weight: 1, effect: 'condition', power: 1 },
      { id: 'tool-upgrade', weight: 1, effect: 'upgrade', power: 1 },
    ];
    output['game/data/loot.json'] = json(gear);
    output['game/data/rooms.json'] = json(levels.map(({ id }, i) => ({
      id, beat: id, layout: 'game/scene.js', threat: config.integrity + i, rewardPool: gear.map((item) => item.id),
    })));
    output['design/seed-sweep.json'] = json([[1, 'informed'], [11, 'idle'], [17, 'informed']].map(([seed, policy]) => {
      const r = run(seed, policy);
      return { seed, opening: 'Fixed first encounter with visible intent ' + r.opening.intent, forks: config.rounds - 1, outcome: r.outcome, steps: r.turn };
    }));
  }
  if (config.family === 'builder-sandbox') output['design/route-cases.json'] = json(
    [[1, 'nominal', 'informed'], [17, 'detour', 'detour']].map(([seed, kind, policy]) => {
      const { route } = run(seed, policy);
      if (!route) throw new Error('Production route evidence was not reached for ' + kind);
      return { seed, case: kind, source: 'left-end', sink: 'right-end', ...route };
    }));
  return output;
}
