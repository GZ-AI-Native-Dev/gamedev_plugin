// Market Day: a chain of ItemDelivery quests written in Spanish. The first arrives by mail;
// each completed delivery starts the next quest. Only the right item and count complete one.
export const ITEMS = {
  parsnip: { id: '24', one: 'chirivía', many: 'chirivías', f: true },
  cauliflower: { id: '190', one: 'coliflor', many: 'coliflores', f: true },
  potato: { id: '192', one: 'patata', many: 'patatas', f: true },
  'green-bean': { id: '188', one: 'judía verde', many: 'judías verdes', f: true },
  kale: { id: '250', one: 'col rizada', many: 'coles rizadas', f: true },
  egg: { id: '176', one: 'huevo', many: 'huevos', f: false },
  milk: { id: '184', one: 'leche', many: 'botellas de leche', f: true },
  melon: { id: '254', one: 'melón', many: 'melones', f: false },
  tomato: { id: '256', one: 'tomate', many: 'tomates', f: false },
  blueberry: { id: '258', one: 'arándano', many: 'arándanos', f: false },
  corn: { id: '270', one: 'maíz', many: 'mazorcas de maíz', f: false },
  pumpkin: { id: '276', one: 'calabaza', many: 'calabazas', f: true },
};
const NUMBERS = ['cero', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte'];
const FIXED = { pair: 2, 'half-dozen': 6, dozen: 12 };
const PACK = 'GameAnything.MarketDay';
export const questId = (i) => `${PACK}_${i + 1}`;

const amount = (n, item) => {
  if (n === 1) return `${item.f ? 'una' : 'un'} ${item.one}`;
  return `${n === 1 ? '' : NUMBERS[n]} ${item.many}`.trim();
};
function order(o) {
  const item = ITEMS[o.item];
  switch (o.pattern) {
    case 'pair': return `un par de ${item.many}`;
    case 'half-dozen': return `media docena de ${item.many}`;
    case 'dozen': return `una docena de ${item.many}`;
    case 'not-but': return `${ITEMS[o.decoy].many} no, sino ${amount(o.count, item)}`;
    default: return amount(o.count, item);
  }
}

export function checkParams(params) {
  const problems = [];
  params.orders.forEach((o, i) => {
    if (FIXED[o.pattern] && o.count !== FIXED[o.pattern]) problems.push(`orders[${i}].count must be ${FIXED[o.pattern]} for ${o.pattern}`);
    if (o.pattern === 'not-but' && (o.decoy === 'none' || o.decoy === o.item)) problems.push(`orders[${i}] needs a decoy different from the item`);
    if (o.pattern !== 'not-but' && o.decoy !== 'none') problems.push(`orders[${i}].decoy is only for not-but`);
  });
  if (!params.orders.some((o) => o.pattern !== 'number')) problems.push('at least one order must use a quantity word or «sino»');
  return problems;
}

const clean = (text) => text.replaceAll('/', '-');

/** Returns { manifest, content } for Content Patcher. */
export function content(params, locale) {
  const intro = locale === 'zh-CN'
    ? 'Game-Anything：集市日。订单都用西班牙语写成，读懂后把货送给写信的人。'
    : 'Game-Anything: Market Day. Orders are written in Spanish; read them and deliver to the writer.';
  const quests = {};
  params.orders.forEach((o, i) => {
    const item = ITEMS[o.item];
    const next = i + 1 < params.orders.length ? questId(i + 1) : '-1';
    const want = o.pattern === 'not-but' ? `no necesito ${ITEMS[o.decoy].many}, sino ${amount(o.count, item)}` : `necesito ${order(o)}`;
    const text = clean(`¡Hola! Soy ${o.npc}. Para el mercado ${want}. ¿Me lo traes, por favor?`);
    const thanks = clean(`¡Perfecto, justo lo que pedí! Muchas gracias.`);
    quests[questId(i)] = [
      'ItemDelivery', clean(`Pedido de ${o.npc}`), text, clean(`Lleva el pedido a ${o.npc}.`),
      `${o.npc} ${item.id} ${o.count}`, next, String(o.reward), '-1', 'true', thanks,
    ].join('/');
  });
  const mail = `${clean(intro)}^^${clean(`Querido granjero: tengo un pedido para ti. Mira tu diario.`)} %item quest ${questId(0)} true %%[#]Mercado`;
  return {
    manifest: {
      Name: 'Game-Anything Market Day', Author: 'Game-Anything', Version: '1.0.0',
      Description: intro, UniqueID: PACK, UpdateKeys: [],
      ContentPackFor: { UniqueID: 'Pathoschild.ContentPatcher', MinimumVersion: '2.0.0' },
    },
    content: {
      Format: '2.0.0',
      Changes: [
        { Action: 'EditData', Target: 'Data/Quests', Entries: quests },
        { Action: 'EditData', Target: 'Data/mail', Entries: { [`${PACK}_Start`]: mail } },
        { Action: 'EditData', Target: 'Data/TriggerActions', Entries: { [`${PACK}_Start`]: {
          Id: `${PACK}_Start`, Trigger: 'DayStarted', Condition: `!PLAYER_HAS_MAIL Current ${PACK}_Start Any`,
          Actions: [`AddMail Current ${PACK}_Start now`], MarkActionApplied: true,
        } } },
      ],
    },
  };
}
