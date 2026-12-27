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
import { play, type Outcome } from './engine.ts';
import { judge, withoutCards } from './promises.ts';
import { giftCards } from './shelf.ts';
import type { Basket, Cents, Guard, Intent, Plan, Product, Step, Store } from './types.ts';

export interface Bound { items: number; pair: Cents }
export interface Hole { plan: Plan; lost: Cents; why: string }
export interface Proof {
  proven: boolean;
  /** What has to be true of the whole store, and isn't. */
  missing: string[];
  holes: Hole[];
  bound: Bound;
  baskets: number;
  /** Single orders with every way to send things back. */
  orders: number;
  /** The most that rounding can give away on one order. */
  rounding: Cents;
}

const has = (s: Store, type: Guard['type']) => s.guards.some((g) => g.type === type);

/** Every basket of up to `items` things, and every pair of products up to `pair` each. */
export function* everyBasket(store: Store, { items, pair }: Bound): Generator<Basket> {
  const p = store.products;
  function* fill(i: number, left: number, b: Basket): Generator<Basket> {
    if (i === p.length) { if (left < items) yield { ...b }; return; }
    for (let n = 0; n <= left; n++) { if (n) b[p[i]!.id] = n; yield* fill(i + 1, left - n, b); }
    delete b[p[i]!.id];
  }
  yield* fill(0, items, {});
  const most = (x: Product) => Math.floor(pair / x.price);
  for (let i = 0; i < p.length; i++) {
    for (let n = items + 1; n <= most(p[i]!); n++) yield { [p[i]!.id]: n };
    for (let j = i + 1; j < p.length; j++) for (let n = 1; n <= most(p[i]!); n++) for (let m = Math.max(1, items + 1 - n); m <= most(p[j]!); m++) yield { [p[i]!.id]: n, [p[j]!.id]: m };
  }
}

const subsets = <T,>(xs: T[]): T[][] => xs.reduce<T[][]>((all, x) => [...all, ...all.map((s) => [...s, x])], [[]]);

/** The parts of the argument that are about the store as a whole. */
export function wholeStore(store: Store, intent: Intent): string[] {
  const out: string[] = [];
  if (store.rules.some((r) => r.oncePerShopper && !r.code)) out.push('a deal that works once per shopper has no code, so nobody can choose to leave it out');
  if (store.points && !has(store, 'points_settle')) out.push('points that are already spent are not taken out of a refund');
  if ((store.reward || store.referral) && !has(store, 'thanks_settle')) out.push('reward cards that are already spent are not taken out of a refund');
  if (intent.promises.some((p) => p.type === 'one_each') && (store.referral || store.rules.some((r) => r.oncePerShopper)) && !has(store, 'one_card_one_shopper')) out.push('a second account counts as a second person');
  return out;
}

export function* prove(store: Store, intent: Intent, bound: Bound = { items: 4, pair: 30_000 }): Generator<number, Proof> {
  const proof: Proof = { proven: false, missing: wholeStore(store, intent), holes: [], bound, baskets: 0, orders: 0, rounding: 0 };
  const { reward: _r, referral: _f, ...rest } = store;
  const core: Store = rest;
  const codes = [...new Set(store.rules.flatMap((r) => (r.code ? [r.code] : [])))];
  const once = new Set(store.rules.filter((r) => r.oncePerShopper).map((r) => r.id));
  const cards = giftCards(store);
  const noThanks = has(store, 'gift_cards_no_thanks');
  const wants = (t: string) => intent.promises.find((p) => p.type === t);
  const keep = wants('earned_after_return'), free = wants('no_free_money'), limit = wants('max_off');
  const except = keep?.type === 'earned_after_return' ? keep.except : [];
  const judged: Store = except.length ? { ...core, guards: [...core.guards, ...except.map((rule) => ({ type: 'recheck' as const, rule }))] } : core;
  const linked = has(store, 'one_card_one_shopper');

  const buy = (items: Basket, c: string[]): Step => ({ do: 'buy', items, codes: c, usePoints: false, useGiftCard: false });
  const key = (b: Basket) => { let s = ''; for (const p of store.products) if (b[p.id]) s += `${p.id}*${b[p.id]},`; return s; };
  const memo = new Map<string, Outcome>();
  const fresh = (items: Basket, c: string[]) => {
    const k = `${key(items)}|${c.join()}`;
    let o = memo.get(k);
    if (!o) { if (memo.size > 300_000) memo.clear(); memo.set(k, o = play(judged, [buy(items, c)])); }
    return o;
  };
  const worst = new Map<string, Hole>();
  const hole = (why: string, plan: Plan, lost: Cents) => {
    if (lost <= 2) { proof.rounding = Math.max(proof.rounding, lost); return; }
    const old = worst.get(why);
    if (!old || lost > old.lost) worst.set(why, { why, plan, lost });
  };
  /** Goods in one order that count toward a reward or an invitation. */
  const counted = (o: Outcome) => { const x = o.books.orders[0]!; return x.priced.lines.reduce((n, l, i) => n + (noThanks && l.product.giftCard ? 0 : l.off.reduce((m, off) => m - Math.round((off * x.kept[i]!) / l.qty), l.product.price * x.kept[i]!)), 0); };

  const look = (plan: Plan, o: Outcome) => {
    proof.orders++;
    const x = o.books.orders[0]!;
    if (free) {
      const spent = store.reward || store.referral ? counted(o) : 0;
      const thanks = (store.reward ? (spent * store.reward.card) / store.reward.every : 0) + (store.referral && !linked && spent >= store.referral.min ? store.referral.card : 0);
      hole('free', plan, Math.floor(thanks - o.net));
    }
    if (limit?.type === 'max_off') {
      const f = judge(store, { words: '', promises: [limit] }, plan, 1);
      if (f) hole('limit', plan, f.amount);
    }
    const typed = x.codes.filter((c) => store.rules.some((r) => r.code === c && (!once.has(r.id) || x.priced.applied.some((a) => a.id === r.id))));
    if (plan.length > 1 && keep) {
      const honest = Object.keys(o.kept).length ? Math.min(...subsets(typed).map((c) => fresh(o.kept, c).net)) : 0;
      hole('return', plan, honest - o.net);
    }
    if (plan.length === 1 && free && cards.length && cards.some((c) => o.kept[c.id])) {
      const bare = withoutCards(store, plan)[0];
      const all = bare ? subsets(typed).map((c) => fresh(bare.items, c)) : [];
      hole('cards', plan, (all.length ? Math.min(...all.map((a) => a.net)) : 0) - o.net);
      if (store.reward && counted(o) > (all.length ? Math.max(...all.map(counted)) : 0) + 2) hole('cards count', plan, Math.ceil((counted(o) * store.reward.card) / store.reward.every));
    }
  };

  let ticks = 0;
  for (const items of everyBasket(store, bound)) {
    proof.baskets++;
    const ids = Object.keys(items);
    const size = ids.reduce((n, id) => n + items[id]!, 0);
    for (const c of subsets(codes)) {
      const first = [buy(items, c)];
      const o = play(judged, first);
      // Codes that do nothing here make the same order as leaving them out.
      if (c.some((code) => !o.books.orders[0]!.priced.applied.some((r) => r.code === code))) continue;
      look(first, o);
      if (++ticks % 200 === 0) yield proof.orders;
      if (!o.rulesUsed.length && !store.points) continue;
      const seen = new Set<string>();
      const open: { plan: Plan; o: Outcome }[] = [{ plan: first, o }];
      while (open.length) {
        const at = open.pop()!;
        const have = at.o.kept;
        const back = Object.keys(have);
        // Small baskets go back in every way. Large ones: any number of either product, or all of both.
        let ways: Basket[] = [{}];
        for (const id of back) ways = ways.flatMap((w) => Array.from({ length: have[id]! + 1 }, (_, n) => (n ? { ...w, [id]: n } : w)));
        if (size > bound.items) { if (at.plan.length > 1) continue; ways = ways.filter((w) => Object.keys(w).length === 1 || back.every((id) => w[id] === have[id])); }
        for (const w of ways) {
          if (!Object.keys(w).length) continue;
          const plan: Plan = [...at.plan, { do: 'return', order: 0, items: w }];
          const next = play(judged, plan);
          if (next.refused) continue;
          const b = next.books.orders[0]!;
          const name = `${b.kept.join()}|${b.held}|${b.earnedLeft}`;
          if (seen.has(name)) continue;
          seen.add(name);
          look(plan, next);
          open.push({ plan, o: next });
        }
      }
    }
  }
  proof.holes = [...worst.values()].sort((a, b) => b.lost - a.lost);
  proof.proven = proof.missing.length === 0 && proof.holes.length === 0;
  return proof;
}
