/**
 * Proves that a store can't be robbed, instead of attacking it and finding nothing.
 *
 * Orders only touch each other through what a shopper carries from one to the next: codes used up, points, gift cards, spending
 * toward a reward. With the right safeguards all of that is worth its face value and debts are always settled, so a long theft
 * would have to be made of single orders that each lose a little. That turns a question about any number of orders into one about
 * every single order, and those can all be tried. docs/PROOF.md has the argument in full.
 *
 * When an order does lose money, it comes back as the plan that shows it.
 */
import { priceBasket, type Priced } from './engine.ts';
import type { Basket, Bound, Cents, Guard, Hole, Intent, Plan, Product, Proven, Step, Store } from './types.ts';

/** Losses this small come from rounding to whole cents. */
export const ROUNDING: Cents = 2;
export const BOUND: Bound = { items: 4, pair: 50_000 };

/** From the biggest down. A store with many products, or very cheap ones, gets the first that can be gone through in a few seconds. */
const BOUNDS: Bound[] = [BOUND, ...[40_000, 30_000, 20_000].map((pair) => ({ items: 4, pair })), ...[30_000, 20_000, 10_000].map((pair) => ({ items: 3, pair })), ...[20_000, 10_000, 5_000, 0].map((pair) => ({ items: 2, pair })), { items: 1, pair: 0 }];
const MOST_ORDERS = 10_000_000;
/** Every basket is kept with its price at every set of codes, so this is about memory. */
const MOST_PRICES = 250_000;
/** Products a proof looks at when there are too many for all of them. */
const ENOUGH = 12;

const biggest = (store: Store, most: number): Bound => {
  const n = store.products.length;
  const codes = 2 ** new Set(store.rules.flatMap((r) => (r.code ? [r.code] : []))).size;
  return BOUNDS.find(({ items, pair }) => {
    let small = 1;
    for (let i = 1; i <= items; i++) small = (small * (n + i)) / i;
    // One product in any amount up to q has this many leftovers in all, and two products multiply.
    const top = store.products.map((p) => Math.floor(pair / Math.max(1, p.price)));
    const ofUpToTwo = (each: number[]) => { const sum = each.reduce((a, b) => a + b, 0); return sum + (sum * sum - each.reduce((a, b) => a + b * b, 0)) / 2; };
    return codes * (small + ofUpToTwo(top)) <= MOST_PRICES && codes * (small * 2 ** items + ofUpToTwo(top.map((q) => (q * (q + 3)) / 2))) <= most;
  }) ?? BOUNDS.at(-1)!;
};

/** The products that matter most to the deals: every one that a deal names, then the cheapest and the dearest of each kind, first the gift cards and the kinds that a deal names. */
function mattering(store: Store): Product[] {
  const items = store.rules.flatMap((r) => [...r.when.map((c) => (c.type === 'buy' ? c.item : c.on)), ...('item' in r.then ? [r.then.item] : 'on' in r.then ? [r.then.on] : [])]);
  const named = new Set(items.flatMap((x) => (x.type === 'product' ? [x.id] : [])));
  const kinds = new Set(items.flatMap((x) => (x.type === 'category' ? [x.id] : [])));
  const chosen = new Set(store.products.filter((p) => named.has(p.id)));
  const groups = new Map<string, Product[]>();
  for (const p of store.products) { const k = p.giftCard ? '' : p.category; const group = groups.get(k); if (group) group.push(p); else groups.set(k, [p]); }
  const order = [...groups].sort(([a], [b]) => Number(b === '' || kinds.has(b)) - Number(a === '' || kinds.has(a)));
  for (const [, group] of order) for (const p of [group.reduce((a, b) => (b.price < a.price ? b : a)), group.reduce((a, b) => (b.price > a.price ? b : a))]) if (chosen.size < ENOUGH) chosen.add(p);
  return store.products.filter((p) => chosen.has(p));
}

/** The size of proof this store gets. With so many products that not even three things of any kind fit, the ones that matter are proven to a bigger size. */
export function boundFor(store: Store, most = MOST_ORDERS): Bound {
  const all = biggest(store, most);
  if (all.items >= 3) return all;
  const some = mattering(store);
  const size = biggest({ ...store, products: some }, most);
  return size.items > all.items ? { ...size, among: some.map((p) => p.id) } : all;
}

/** The store with only the products a proof of this size is about. */
const cut = (store: Store, { among }: Bound): Store => { if (!among) return store; const ids = new Set(among); return { ...store, products: store.products.filter((p) => ids.has(p.id)) }; };

/** Whether a proof of this size is about this plan, which takes that every order in it is. */
export const within = (store: Store, { items, pair, among }: Bound, plan: Plan): boolean => plan.every((step) => {
  if (step.do !== 'buy') return true;
  const held = Object.entries(step.items).filter(([, n]) => n > 0);
  if (among && held.some(([id]) => !among.includes(id))) return false;
  if (held.reduce((n, [, qty]) => n + qty, 0) <= items) return true;
  return held.length <= 2 && held.every(([id, qty]) => qty * store.products.find((p) => p.id === id)!.price <= pair);
});

const has = (s: Store, type: Guard['type']) => s.guards.some((g) => g.type === type);

/** What is in a basket: places in the catalog, and how many of each. Only the ones that are in it, because a catalog can have thousands. */
type Counts = [product: number, qty: number][];

/** Every basket of up to `items` things, and any amount of any two products, up to `pair` for each. */
export function* everyBasket(store: Store, { items, pair }: Bound): Generator<Counts> {
  const p = store.products;
  function* fill(from: number, room: number, so: Counts): Generator<Counts> {
    if (so.length) yield so;
    if (room > 0) for (let i = from; i < p.length; i++) for (let n = 1; n <= room; n++) yield* fill(i + 1, room - n, [...so, [i, n]]);
  }
  yield* fill(0, items, []);
  const most = p.map((x) => Math.floor(pair / Math.max(1, x.price)));
  for (let i = 0; i < p.length; i++) {
    for (let n = items + 1; n <= most[i]!; n++) yield [[i, n]];
    for (let j = i + 1; j < p.length; j++) for (let n = 1; n <= most[i]!; n++) for (let m = Math.max(1, items + 1 - n); m <= most[j]!; m++) yield [[i, n], [j, m]];
  }
}

/** Whether a shopper can earn a card alone. Nobody can invite themselves once accounts that pay with the same card count as one. */
const thanksToSelf = (s: Store) => !!s.reward || (!!s.referral && !has(s, 'one_card_one_shopper'));

/** The parts of the argument that are about the store as a whole. Each one that is missing is a way for orders to touch each other. */
export function wholeStore(store: Store, intent: Intent): string[] {
  const out: string[] = [];
  const keep = intent.promises.find((p) => p.type === 'earned_after_return');
  if (store.rules.some((r) => r.oncePerShopper && !r.code)) out.push('A deal that works once per shopper has no code, so an honest shopper can’t save it for later.');
  if (store.points && !Number.isInteger(store.points.centsPerPoint)) out.push('A point is worth a fraction of a cent, so rounding adds up.');
  if (store.points && !has(store, 'points_settle')) out.push('Points that are already spent don’t come out of a refund.');
  if (thanksToSelf(store) && !has(store, 'thanks_settle')) out.push('Reward cards that are already spent don’t come out of a refund.');
  if (intent.promises.some((p) => p.type === 'one_each') && (store.referral || store.rules.some((r) => r.oncePerShopper)) && !has(store, 'one_card_one_shopper')) out.push('A second account counts as a second person.');
  if (keep?.type === 'earned_after_return' && keep.except.length && has(store, 'refund_must_cover')) out.push('Some deals may be kept after a return, and other returns can be refused. The proof doesn’t cover both together.');
  return out;
}

/** One basket at one set of codes, as the store prices it. */
interface Row {
  p: Priced;
  /** Which rule of the store each discount belongs to. */
  rule: number[];
  /** Discount per rule of the store, over the whole basket. */
  off: Cents[];
  /** Goods and cards that earn points. */
  base: Cents;
  earned: number;
  /** What it costs in the end: money paid, less gift cards and points in hand. */
  net: Cents;
}

/** Room to work out one order on, kept from one to the next. */
const makeDesk = (n: number) => {
  const column = () => new Float64Array(n);
  return { owed: column(), paidFor: column(), breaks: column(), left: column(), face: column(), counted: column(), fair: column(), list: column(), aside: column(), need: column(), lowest: column(), lets: new Uint8Array(n), by: new Uint32Array(n) };
};

/** Told about every basket: the most that any codes and any way of sending things back can take with it. */
export type Watch = (basket: Counts, lost: Cents, plan: () => Plan) => void;

/** At most this many holes come back, the worst first. */
const MOST_HOLES = 12;

export function* prove(whole: Store, intent: Intent, bound: Bound = boundFor(whole), watch?: Watch): Generator<number, Proven> {
  const store = cut(whole, bound);
  const out: Proven = { proven: false, missing: wholeStore(store, intent), holes: [], bound, baskets: 0, orders: 0, rounding: 0, digest: 0, promises: intent.promises.map((p) => p.type) };
  const { products, rules, points, reward, referral } = store;
  const returns = intent.promises.find((p) => p.type === 'earned_after_return');
  const free = intent.promises.some((p) => p.type === 'no_free_money');
  const limit = intent.promises.find((p) => p.type === 'max_off')?.percent ?? null;
  const except = returns?.type === 'earned_after_return' ? returns.except : [];
  const guards: Guard[] = [...store.guards, ...except.map((rule) => ({ type: 'recheck' as const, rule }))];
  const priced: Store = { ...store, guards };
  const on = (t: Guard['type']) => guards.some((g) => g.type === t);
  const settles = on('points_settle'), noCardPoints = on('gift_cards_no_points'), noCardThanks = on('gift_cards_no_thanks'), cardsFinal = on('gift_cards_final'), linked = on('one_card_one_shopper');
  const cap = guards.find((g) => g.type === 'cap')?.percent ?? null;
  const cpp = points?.centsPerPoint ?? 0;
  const at = new Map(rules.map((r, i) => [r.id, i]));
  const checks = guards.flatMap((g) => (g.type === 'recheck' || g.type === 'refund_must_cover' ? [{ must: g.type === 'refund_must_cover', rule: at.get(g.rule)! }] : []));
  const codes = [...new Set(rules.flatMap((r) => (r.code ? [r.code] : [])))];
  const masks = 1 << codes.length;
  const typed = Array.from({ length: masks }, (_, m) => codes.filter((_, i) => m & (1 << i)));

  // 1. Price every basket at every set of codes. Whatever is left after a return is one of these baskets too.
  const all = [...everyBasket(store, bound)];
  const weight = products.map((_, i) => Math.floor((Math.abs(Math.sin(i * 12.9898 + 78.233) * 43758.5453) % 1) * 2 ** 42) + i + 1);
  const spot = new Map(products.map((p, i) => [p.id, weight[i]!]));
  const place = new Map<number, number>();
  const rows: Row[][] = [];
  /** The least an honest shopper pays for a basket, free to leave out any of these codes. */
  const honest: Cents[][] = [];
  for (const b of all) {
    let id = 0, face = 0;
    const items: Basket = {};
    for (const [i, n] of b) { items[products[i]!.id] = n; id += n * weight[i]!; if (products[i]!.giftCard) face += n * products[i]!.price; }
    if (place.has(id)) throw new Error('Two baskets share a number.');
    place.set(id, rows.length);
    const mine = typed.map((c): Row => {
      const p = priceBasket(priced, items, c, new Set());
      const rule = p.applied.map((r) => at.get(r.id)!);
      const off = rules.map((_, r) => { const i = rule.indexOf(r); return i < 0 ? 0 : p.lines.reduce((n, l) => n + l.off[i]!, 0); });
      const base = p.lines.reduce((n, l) => n + (noCardPoints && l.product.giftCard ? 0 : l.off.reduce((x, o) => x - o, l.list)), 0);
      const earned = points && p.goods > 0 ? Math.floor((base * points.perDollar) / 100) : 0;
      return { p, rule, off, base, earned, net: p.goods + p.shipping - face - earned * cpp };
    });
    rows.push(mine);
    const least = mine.map((r) => r.net);
    for (let i = 0; i < codes.length; i++) for (let m = 0; m < masks; m++) if (m & (1 << i)) least[m] = Math.min(least[m]!, least[m ^ (1 << i)]!);
    honest.push(least);
    if (rows.length % 400 === 0) yield out.orders;
  }
  out.baskets = all.length;

  // One for each kind of loss and each mix of deals, because each can need a rule of its own.
  const worst = new Map<string, Hole>();
  let basket: Counts = [];
  let deals = '';
  const hole = (kind: Hole['kind'], lost: Cents, plan: () => Plan) => {
    if (lost <= 0) return;
    watch?.(basket, lost, plan);
    if (lost <= ROUNDING) { out.rounding = Math.max(out.rounding, lost); return; }
    const name = `${kind} ${deals}`;
    if (lost > (worst.get(name)?.lost ?? 0)) worst.set(name, { kind, lost, plan: plan() });
  };
  const thanksFor = (counted: Cents) => (reward ? (counted * reward.card) / reward.every : 0) + (referral && !linked && counted >= referral.min ? referral.card : 0);
  const thanks = !!reward || !!referral;
  const allowed = (list: Cents) => Math.ceil((list * (100 - limit!)) / 100);

  let room = 4096;
  let desk = makeDesk(room);

  // 2. Every order, and everything that can be left of it after any returns.
  for (const [index, mine] of rows.entries()) {
    basket = all[index]!;
    /** For each leftover of this basket: the row that prices it by itself. */
    let which: Int32Array | null = null;
    for (let m = 0; m < masks; m++) {
      const row = mine[m]!;
      const { lines } = row.p;
      // A code that does nothing here makes the same order as leaving it out.
      if (typed[m]!.some((c) => !row.p.applied.some((r) => r.code === c))) continue;
      const kinds = lines.length;
      deals = row.rule.join();
      const qty = lines.map((l) => l.qty);
      const step: number[] = [];
      let total = 1;
      for (const q of qty) { step.push(total); total *= q + 1; }
      const full = total - 1;
      out.orders += total;
      const w = lines.map((l) => spot.get(l.product.id)!);
      const buy: Step = { do: 'buy', items: Object.fromEntries(lines.map((l) => [l.product.id, l.qty])), codes: typed[m]!, usePoints: false, useGiftCard: false };
      const k = qty.map(() => 0);
      if (!which) {
        which = new Int32Array(total).fill(-1);
        for (let s = 1; s < total; s++) {
          for (let i = 0; i < kinds; i++) { if (++k[i]! <= qty[i]!) break; k[i] = 0; }
          let id = 0;
          for (let i = 0; i < kinds; i++) id += k[i]! * w[i]!;
          which[s] = place.get(id)!;
        }
        k.fill(0);
      }

      // For each leftover: what the shopper still owes for it. That depends on the leftover alone, not on how it came about.
      if (total > room) { room = Math.max(total, room * 2); desk = makeDesk(room); }
      const { owed, paidFor, breaks, left, face, counted, fair, list, aside } = desk;
      /** What is left of a line's price, and of one deal on it, when n of it are kept. */
      const each = (q: number, f: (n: number) => number) => Float64Array.from({ length: q + 1 }, (_, n) => f(n));
      const nets = lines.map((l) => each(l.qty, (n) => l.off.reduce((x, off) => x - Math.round((off * n) / l.qty), l.product.price * n)));
      const broken = checks.flatMap((c) => {
        const was = row.rule.indexOf(c.rule);
        return was < 0 ? [] : [{ ...c, ships: row.p.freeShippingBy === rules[c.rule]!.id, was: lines.map((l) => each(l.qty, (n) => Math.round((l.off[was]! * n) / l.qty))) }];
      });
      const isCard = lines.map((l) => !!l.product.giftCard);
      const prices = lines.map((l) => l.product.price);
      let owedAll = 0, fairAll = 0, leftAll = 0;
      for (let s = 0; s < total; s++) {
        let goods = 0, cardPaid = 0, faces = 0, lists = 0;
        for (let i = 0; i < kinds; i++) {
          const n = k[i]!;
          if (isCard[i]) { faces += prices[i]! * n; cardPaid += nets[i]![n]!; } else { goods += nets[i]![n]!; lists += prices[i]! * n; }
        }
        const kept = goods + cardPaid;
        const again = s === 0 ? null : rows[which[s]!]![m]!;
        let short = 0, shipping = 0, most = 0;
        if (again) for (const c of broken) {
          let before = 0;
          for (let i = 0; i < kinds; i++) before += c.was[i]![k[i]!]!;
          const lost = Math.max(0, before - again.off[c.rule]!);
          const ship = c.ships ? again.p.shipping : 0;
          if (c.must) most = Math.max(most, lost + ship); else { short += lost; shipping += ship; }
        }
        const lostGoods = again ? Math.min(short, Math.max(0, again.p.goods - kept)) : 0;
        const under = cap === null ? 0 : Math.max(0, lists - Math.floor((lists * cap) / 100) - goods);
        const ship = lists > 0 ? row.p.shipping + shipping : 0;
        const owes = kept + Math.max(lostGoods, under) + ship;
        owed[s] = owes;
        paidFor[s] = kept + (lists > 0 ? row.p.shipping : 0);
        // The refund has to cover the worst broken deal, and all of them together.
        breaks[s] = most > 0 ? Math.max(most, lostGoods + shipping) : 0;
        face[s] = faces;
        list[s] = lists;
        aside[s] = cardPaid + ship;
        counted[s] = goods + (noCardThanks ? 0 : cardPaid);
        fair[s] = again ? honest[which[s]!]![m]! : 0;
        let pts = row.earned;
        if (points && (points.takenBackOnReturn || settles)) {
          pts = row.base > 0 ? Math.floor((row.earned * (goods + (noCardPoints ? 0 : cardPaid))) / row.base) : 0;
          if (!points.takenBackOnReturn && cpp > 0) {
            const over = Math.max(0, owes - ship - (again?.p.goods ?? 0));
            if (over > 0 && row.base > 0) pts = Math.min(pts, Math.floor((row.earned * (again?.base ?? 0)) / row.base));
            pts += Math.floor(over / cpp);
          }
        }
        left[s] = Math.min(row.earned, pts);
        owedAll += owes; fairAll += fair[s]!; leftAll += left[s]!;
        for (let i = 0; i < kinds; i++) { if (++k[i]! <= qty[i]!) break; k[i] = 0; }
      }
      const start = row.p.goods + row.p.shipping;
      // Each order gets a number of its own, and the sum doesn't depend on which order comes first.
      let mark = 2166136261;
      for (const x of [row.p.goods, row.p.shipping, row.earned, owedAll, fairAll, leftAll]) mark = Math.imul(mark ^ (x % 4294967296), 16777619);
      out.digest = (out.digest + (mark >>> 0)) % 4294967296;

      /** What is lost with this much money held and this many points left. */
      const free_ = (s: number, held: Cents, pts: number) => (free ? Math.floor(thanksFor(counted[s]!) - (held - face[s]! - pts * cpp)) : 0);
      const limit_ = (s: number, held: Cents) => (limit === null ? 0 : allowed(list[s]!) - (held - aside[s]!));
      const return_ = (s: number, held: Cents, pts: number) => (returns ? fair[s]! - (held - face[s]! - pts * cpp) : 0);

      hole('free', free_(full, start, row.earned), () => [buy]);
      hole('limit', limit_(full, start), () => [buy]);
      if (free && face[full]! > 0) {
        // The same goods without the cards have to cost no more, and count for no less toward a reward.
        let id = 0;
        for (let i = 0; i < kinds; i++) if (!lines[i]!.product.giftCard) id += qty[i]! * w[i]!;
        const bare = id ? rows[place.get(id)!]! : null;
        let lost = Infinity;
        for (let x = 0; x < masks; x++) if ((x & m) === x) {
          const o = bare?.[x];
          const more = thanksToSelf(store) ? Math.max(0, counted[full]! - (o?.p.goods ?? 0)) : 0;
          lost = Math.min(lost, (o?.net ?? 0) - row.net + (more > 0 ? Math.max(ROUNDING + 1, Math.ceil(thanksFor(more))) : 0));
        }
        hole('cards', lost, () => [buy]);
      }

      // The store never holds more for a leftover than it did for whatever that was part of, and a longer way down only adds chances
      // for it to say no. So two returns are enough to reach anything a shopper can reach: one that brings the money down, one to end up here.
      const digit = (s: number, i: number) => Math.floor(s / step[i]!) % (qty[i]! + 1);
      /** What the store has to be holding before it lets a return end here. */
      const { need, lets, lowest, by } = desk;
      for (let s = 0; s < total; s++) {
        need[s] = breaks[s]! > 0 ? breaks[s]! + paidFor[s]! : -Infinity;
        const ok = s < full && start >= need[s]! && !(cardsFinal && face[s]! < face[full]!);
        lets[s] = ok ? 1 : 0;
        lowest[s] = ok ? Math.min(start, owed[s]!) : start;
        by[s] = ok ? s : full;
      }
      for (let i = 0; i < kinds; i++) {
        const wide = step[i]! * (qty[i]! + 1);
        // Going down, each leftover hears from the one with one more of this product.
        for (let base = 0; base < total; base += wide) for (let s = base + wide - step[i]! - 1; s >= base; s--) {
          const up = s + step[i]!;
          if (lowest[up]! < lowest[s]!) { lowest[s] = lowest[up]!; by[s] = by[up]!; }
        }
      }
      const way = (s: number, t: number) => (): Plan => {
        const part = (from: number, to: number): Step => ({ do: 'return', order: 0, items: Object.fromEntries(lines.flatMap((l, i) => (digit(from, i) > digit(to, i) ? [[l.product.id, digit(from, i) - digit(to, i)] as const] : []))) });
        return t === s || t === full ? [buy, part(full, s)] : [buy, part(full, t), part(t, s)];
      };
      const bad = [free_, limit_, return_];
      const tops = [0, 0, 0], ends: { s: number; t: number }[] = [];
      for (let s = 0; s < full; s++) if (lets[s]) {
        const floor = Math.max(lowest[s]!, Math.min(need[s]!, owed[s]!));
        // Nearly every leftover is fine, and this says so in one go.
        const net = floor - face[s]! - left[s]! * cpp;
        if ((!returns || fair[s]! - net <= 0) && (!free || (thanks ? thanksFor(counted[s]!) : 0) - net < 1) && (limit === null || allowed(list[s]!) - (floor - aside[s]!) <= 0)) continue;
        for (let kind = 0; kind < 3; kind++) {
          const could = bad[kind]!(s, floor, left[s]!);
          if (could <= tops[kind]!) continue;
          const t = by[s]!;
          const real = (t: number) => bad[kind]!(s, Math.min(t === full ? start : Math.min(start, owed[t]!), owed[s]!), Math.min(left[t]!, left[s]!));
          // Whatever brought the money down the most is usually the way there. If the store says no to that, look at every other way.
          if (lowest[t]! >= need[s]! && real(t) === could) { tops[kind] = could; ends[kind] = { s, t }; continue; }
          const top = lines.map((_, i) => digit(s, i));
          const at = [...top];
          for (let t = s; ; ) {
            if ((t === s || t === full || (lets[t] && Math.min(start, owed[t]!) >= need[s]!)) && real(t) > tops[kind]!) { tops[kind] = real(t); ends[kind] = { s, t }; }
            let i = 0;
            while (i < kinds && at[i] === qty[i]) { t -= (qty[i]! - top[i]!) * step[i]!; at[i] = top[i]!; i++; }
            if (i === kinds) break;
            at[i]!++;
            t += step[i]!;
          }
        }
      }
      for (const [i, kind] of (['free', 'limit', 'return'] as const).entries()) if (tops[i]! > 0) hole(kind, tops[i]!, way(ends[i]!.s, ends[i]!.t));
    }
    if (index % 100 === 0) yield out.orders;
  }
  const found = [...worst.values()].sort((a, b) => b.lost - a.lost);
  const first = found.filter((h, i) => found.findIndex((x) => x.kind === h.kind) === i);
  out.holes = [...first, ...found.filter((h) => !first.includes(h))].slice(0, MOST_HOLES).sort((a, b) => b.lost - a.lost);
  out.proven = out.missing.length === 0 && out.holes.length === 0;
  return out;
}

/** What a person can download: enough for a program that knows nothing of this one to do the whole proof again. check/check.js does. */
export interface ProofFile { format: 'ferret-proof'; version: 1; store: Store; promises: Intent['promises']; bound: Bound; claim: { baskets: number; orders: number; rounding: Cents; digest: number } }

export function proofFile(store: Store, intent: Intent, p: Proven): ProofFile | null {
  if (!p.proven) return null;
  return { format: 'ferret-proof', version: 1, store: cut(store, p.bound), promises: intent.promises.filter((x) => p.promises.includes(x.type)), bound: { items: p.bound.items, pair: p.bound.pair }, claim: { baskets: p.baskets, orders: p.orders, rounding: p.rounding, digest: p.digest } };
}

/** Two products, every amount of each up to `pair`: the most that one order of exactly that can take, however it is sent back. */
export interface Slice { across: number; down: number; lost: Uint32Array; planAt(x: number, y: number): Plan | null }

export function slice(store: Store, intent: Intent, a: string, b: string, pair: Cents = BOUND.pair): Slice {
  const products = [a, b].map((id) => store.products.find((p) => p.id === id)!);
  const [across, down] = products.map((p) => Math.floor(pair / p.price) + 1) as [number, number];
  const lost = new Uint32Array(across * down);
  const plans = new Map<number, Plan>();
  const it = prove({ ...store, products }, intent, { items: 0, pair }, (basket, l, plan) => {
    const i = basket.reduce((at, [product, qty]) => at + qty * (product ? across : 1), 0);
    if (l > lost[i]!) { lost[i] = l; plans.set(i, plan()); }
  });
  while (!it.next().done);
  return { across, down, lost, planAt: (x, y) => plans.get(y * across + x) ?? null };
}
