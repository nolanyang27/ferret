/** The rule language: one line per rule, readable by a store owner and by the engine. */
import type { Cents, Condition, Effect, Guard, Product, Rule, Selector, Store } from './types.ts';

export interface Problem { line: number; message: string }

export const money = (c: Cents) => `${c < 0 ? '-' : ''}$${(Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const short = (c: Cents) => money(c).replace(/\.00$/, '');
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'rule';
const same = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ').replace(/s\b/g, '');

class Unreadable extends Error {}
const fail = (message: string): never => { throw new Unreadable(message); };

// ---------------------------------------------------------------- writing

export function formatSelector(s: Selector, store: Store): string {
  if (s.type === 'any') return 'everything';
  if (s.type === 'category') return `any ${s.id}`;
  return store.products.find((p) => p.id === s.id)?.name ?? s.id;
}

export function formatRule(r: Rule, store: Store): string {
  const when = r.when.map((c) =>
    c.type === 'buy' ? `buy ${c.qty} ${formatSelector(c.item, store)}` : `spend ${short(c.min)}${c.on.type === 'any' ? '' : ` on ${formatSelector(c.on, store)}`}`);
  const e = r.then;
  const gets =
    e.type === 'percent' ? `${e.off}% off ${formatSelector(e.on, store)}`
    : e.type === 'amount' ? `${short(e.off)} off`
    : e.type === 'free' ? `${e.qty} ${formatSelector(e.item, store)} free`
    : 'free shipping';
  const head = r.code ? `code ${r.code}` : `sale "${r.name}"`;
  return `${head}: ${[...when, (when.length ? 'get ' : '') + gets, ...(r.oncePerOrder ? ['once per order'] : []), ...(r.oncePerShopper ? ['once per shopper'] : [])].join(', ')}`;
}

export function formatGuard(g: Guard, store: Store): string {
  const name = (id: string) => `"${store.rules.find((r) => r.id === id)?.name ?? id}"`;
  switch (g.type) {
    case 'recheck': return `on return, take back ${name(g.rule)} if it is no longer earned`;
    case 'refund_must_cover': return `refuse a return that breaks ${name(g.rule)} if the refund can't cover it`;
    case 'skip_gift_cards': return `${name(g.rule)} ignores gift cards`;
    case 'no_combine': return `${name(g.rules[0])} and ${name(g.rules[1])} can't be used together`;
    case 'cap': return `nobody gets more than ${g.percent}% off what they keep`;
    case 'gift_cards_final': return "gift cards can't be returned";
    case 'gift_cards_no_points': return 'gift cards earn no points';
    case 'points_settle': return 'points already spent come out of the refund';
    case 'cards_cost_money': return "gift cards can't be bought with points or other gift cards";
    case 'thanks_settle': return 'reward cards go back when the spending behind them does, spent or not';
    case 'thanks_wait': return "reward cards can't be spent until the return window closes";
    case 'gift_cards_no_thanks': return 'gift cards earn no reward cards';
    case 'one_card_one_shopper': return 'accounts that pay with the same card count as one shopper';
  }
}

export function formatStore(s: Store): string {
  return [
    `store "${s.name}"`,
    ...s.products.map((p) => `product "${p.name}" ${short(p.price)} ${p.giftCard ? 'gift card' : p.category}`),
    ...(s.shipping ? [`shipping: ${short(s.shipping)}`] : []),
    ...(s.points ? [`points: earn ${s.points.perDollar} per $1, worth ${s.points.centsPerPoint} cents each, ${s.points.takenBackOnReturn ? 'taken back' : 'kept'} on return`] : []),
    ...(s.reward ? [`reward "${s.reward.name}": every ${short(s.reward.every)} spent, get a ${short(s.reward.card)} gift card, ${s.reward.takenBackOnReturn ? 'taken back' : 'kept'} on return`] : []),
    ...(s.referral ? [`referral: a new shopper spends ${short(s.referral.min)}, whoever invited them gets a ${short(s.referral.card)} gift card, ${s.referral.takenBackOnReturn ? 'taken back' : 'kept'} on return`] : []),
    ...s.rules.map((r) => formatRule(r, s)),
    ...s.guards.map((g) => `guard: ${formatGuard(g, s)}`),
  ].join('\n') + '\n';
}

// ---------------------------------------------------------------- reading

function readMoney(text: string): Cents {
  const m = /^\$?(\d{1,6}(?:,\d{3})*(?:\.\d{1,2})?)$/.exec(text.trim());
  if (!m) return fail(`"${text.trim()}" isn't an amount. Write it like $20.`);
  const cents = Math.round(Number(m[1]!.replace(/,/g, '')) * 100);
  return cents > 0 ? cents : fail('The amount has to be more than $0.');
}

function readQty(text: string): number {
  const n = Number(text);
  return n >= 1 && n <= 100 ? n : fail('Use a number from 1 up to 100.');
}

function readSelector(text: string, store: Store): Selector {
  const t = same(text);
  if (/^(everything|the order|anything|all items|all item|any item)$/.test(t)) return { type: 'any' };
  const product = store.products.find((p) => same(p.name) === t || p.id === text.trim());
  if (product) return { type: 'product', id: product.id };
  const cat = t.replace(/^(any|all) /, '');
  const category = store.products.find((p) => same(p.category) === cat)?.category;
  if (category) return { type: 'category', id: category };
  return fail(`This store doesn't sell "${text.trim()}". Use a product name, or "any" and a category.`);
}

function readEffect(text: string, store: Store): Effect {
  let m: RegExpExecArray | null;
  if (/^free (shipping|delivery)$/i.test(text)) return { type: 'free_shipping' };
  if ((m = /^([\d.]+)\s*% off(?: (.+))?$/i.exec(text))) {
    const off = Number(m[1]);
    if (!(off >= 1 && off <= 100)) fail('A percentage has to be between 1 and 100.');
    return { type: 'percent', off, on: m[2] ? readSelector(m[2], store) : { type: 'any' } };
  }
  if ((m = /^(\d+) (.+?) free$/i.exec(text))) return { type: 'free', item: readSelector(m[2]!, store), qty: readQty(m[1]!) };
  if ((m = /^(\$?[\d.,]+) off(?: (?:the )?order)?$/i.exec(text))) return { type: 'amount', off: readMoney(m[1]!) };
  return fail(`I can't tell what the shopper gets from "${text}". Try "10% off everything", "$20 off", "1 Wool Socks free" or "free shipping".`);
}

const LONG = 'Keep the name to 60 characters.';

function readRule(line: string, store: Store, taken: Set<string>): Rule {
  const head = /^(?:sale\s+"([^"]{1,60})"|code\s+([A-Za-z0-9_-]{2,24}))\s*:\s*(.*)$/i.exec(line);
  if (!head) {
    if (/^sale\s+"[^"]{61,}"/i.test(line)) fail(LONG);
    if (/^code\s+[^\s:]+\s*:/i.test(line)) fail('A code is 2 to 24 letters, numbers, dashes or underscores.');
    return fail('Start with  sale "Name":  or  code NAME:');
  }
  const code = head[2]?.toUpperCase();
  if (code && taken.has(slug(code))) fail(`There is already a code ${code}.`);
  // Guards and people both find a rule by its name, so two sales never share one.
  const wanted = head[1] ?? code!;
  let name = wanted;
  for (let n = 2; taken.has(slug(name)); n++) name = `${wanted} ${n}`;
  const when: Condition[] = [];
  let then: Effect | null = null;
  let once = false;
  let oncePerOrder = false;
  // A comma inside a number ($1,000) is not a separator.
  for (const raw of head[3]!.split(/,(?!\d{3}\b)/)) {
    const part = raw.trim();
    let m: RegExpExecArray | null;
    if (!part) continue;
    if (/^once per order$/i.test(part)) oncePerOrder = true;
    else if (/^once per (shopper|customer|person)$/i.test(part)) once = true;
    else if ((m = /^buy (\d+) (.+)$/i.exec(part))) when.push({ type: 'buy', qty: readQty(m[1]!), item: readSelector(m[2]!, store) });
    else if ((m = /^spend (\$?[\d.,]+)(?: on (.+))?$/i.exec(part))) when.push({ type: 'spend', min: readMoney(m[1]!), on: m[2] ? readSelector(m[2], store) : { type: 'any' } });
    else if (then) fail('One rule can give one thing. Put the second one on its own line.');
    else then = readEffect(part.replace(/^get /i, ''), store);
  }
  if (!then) return fail('Say what the shopper gets, such as "get $20 off".');
  const id = slug(name);
  taken.add(id);
  return { id, name, ...(code ? { code } : {}), when, then, ...(once ? { oncePerShopper: true } : {}), ...(oncePerOrder ? { oncePerOrder: true } : {}) };
}

function readGuard(text: string, store: Store): Guard {
  const rule = (name: string) => store.rules.find((r) => same(r.name) === same(name))?.id ?? fail(`There is no rule called "${name}".`);
  let m: RegExpExecArray | null;
  if ((m = /^on return, take back "(.+)" if it is no longer earned$/i.exec(text))) return { type: 'recheck', rule: rule(m[1]!) };
  if ((m = /^refuse a return that breaks "(.+)" if the refund can't cover it$/i.exec(text))) return { type: 'refund_must_cover', rule: rule(m[1]!) };
  if ((m = /^"(.+)" ignores gift cards$/i.exec(text))) return { type: 'skip_gift_cards', rule: rule(m[1]!) };
  if ((m = /^"(.+)" and "(.+)" can't be used together$/i.exec(text))) return { type: 'no_combine', rules: [rule(m[1]!), rule(m[2]!)] };
  if ((m = /^nobody gets more than (\d+)% off what they keep$/i.exec(text))) return { type: 'cap', percent: Number(m[1]) };
  if (/^gift cards can't be returned$/i.test(text)) return { type: 'gift_cards_final' };
  if (/^gift cards earn no points$/i.test(text)) return { type: 'gift_cards_no_points' };
  if (/^points already spent come out of the refund$/i.test(text)) return { type: 'points_settle' };
  if (/^gift cards can't be bought with points or other gift cards$/i.test(text)) return { type: 'cards_cost_money' };
  if (/^reward cards go back when the spending behind them does(?:, spent or not)?$/i.test(text)) return { type: 'thanks_settle' };
  if (/^reward cards can't be spent until the return window closes$/i.test(text)) return { type: 'thanks_wait' };
  if (/^gift cards earn no reward cards$/i.test(text)) return { type: 'gift_cards_no_thanks' };
  if (/^accounts that pay with the same card count as one shopper$/i.test(text)) return { type: 'one_card_one_shopper' };
  return fail("I don't know that guard.");
}

function eachLine(text: string, read: (line: string) => void): Problem[] {
  const problems: Problem[] = [];
  text.split('\n').forEach((raw, i) => {
    const line = raw.replace(/[“”]/g, '"').replace(/[’]/g, "'").trim();
    if (!line || line.startsWith('#')) return;
    try {
      read(line);
    } catch (e) {
      if (!(e instanceof Unreadable)) throw e;
      problems.push({ line: i + 1, message: e.message });
    }
  });
  return problems;
}

/** Read sale and code lines for a store that already exists. */
export function parseRules(text: string, store: Store): { rules: Rule[]; problems: Problem[] } {
  const rules: Rule[] = [];
  const taken = new Set(store.rules.flatMap((r) => [r.id, slug(r.name)]));
  const problems = eachLine(text, (line) => rules.push(readRule(line, store, taken)));
  return { rules, problems };
}

/** Read guard lines, with or without the "guard:" in front. */
export function parseGuards(text: string, store: Store): { guards: Guard[]; problems: Problem[] } {
  const guards: Guard[] = [];
  const problems = eachLine(text, (line) => guards.push(readGuard(line.replace(/^guard\s*:\s*/i, ''), store)));
  return { guards, problems };
}

/** Read a whole store file. */
export function parseStore(text: string): { store: Store; problems: Problem[] } {
  const store: Store = { id: 'store', name: 'Store', products: [], rules: [], shipping: 0, guards: [] };
  const taken = new Set<string>();
  const problems = eachLine(text, (line) => {
    let m: RegExpExecArray | null;
    if ((m = /^store\s+"(.+)"$/i.exec(line))) {
      if (m[1]!.length > 60) fail(LONG);
      store.name = m[1]!;
      store.id = slug(m[1]!);
    } else if ((m = /^product\s+"(.+)"\s+(\$?[\d.,]+)\s+(.+)$/i.exec(line))) {
      if (m[1]!.length > 60) fail(LONG);
      const card = /^gift cards?$/i.test(m[3]!);
      const p: Product = { id: slug(m[1]!), name: m[1]!, price: readMoney(m[2]!), category: card ? 'gift cards' : m[3]!, ...(card ? { giftCard: true } : {}) };
      if (store.products.some((x) => x.id === p.id)) fail(`"${p.name}" is listed twice.`);
      store.products.push(p);
    } else if ((m = /^shipping\s*:\s*(.+)$/i.exec(line))) store.shipping = readMoney(m[1]!);
    else if ((m = /^points\s*:\s*earn ([\d.]+) per \$1, worth ([\d.]+) cents? each, (taken back|kept) on return$/i.exec(line))) {
      store.points = { perDollar: Number(m[1]), centsPerPoint: Number(m[2]), takenBackOnReturn: m[3]!.toLowerCase() === 'taken back' };
    } else if ((m = /^reward\s+"([^"]{1,60})"\s*:\s*every (\$?[\d.,]+) spent, get an? (\$?[\d.]+) gift card, (taken back|kept) on return$/i.exec(line))) {
      if (store.reward) fail('One reward program is enough. Change the one above.');
      store.reward = { name: m[1]!, every: readMoney(m[2]!), card: readMoney(m[3]!), takenBackOnReturn: m[4]!.toLowerCase() === 'taken back' };
    } else if ((m = /^referral\s*:\s*a new shopper spends (\$?[\d.,]+), whoever invited them gets an? (\$?[\d.]+) gift card, (taken back|kept) on return$/i.exec(line))) {
      store.referral = { min: readMoney(m[1]!), card: readMoney(m[2]!), takenBackOnReturn: m[3]!.toLowerCase() === 'taken back' };
    } else if ((m = /^guard\s*:\s*(.+)$/i.exec(line))) store.guards.push(readGuard(m[1]!, store));
    else if (/^store\b/i.test(line)) fail('Write the name like this:  store "Your store"');
    else if (/^product\b/i.test(line)) fail('Write a product like this:  product "Trail Boots" $120 shoes');
    else if (/^shipping\b/i.test(line)) fail('Write shipping like this:  shipping: $5');
    else if (/^points\b/i.test(line)) fail('Write points like this:  points: earn 1 per $1, worth 2 cents each, taken back on return');
    else if (/^reward\b/i.test(line)) fail('Write a reward like this:  reward "Regulars": every $100 spent, get a $10 gift card, kept on return');
    else if (/^referral\b/i.test(line)) fail('Write it like this:  referral: a new shopper spends $50, whoever invited them gets a $15 gift card, kept on return');
    else store.rules.push(readRule(line, store, taken));
  });
  return { store, problems };
}
