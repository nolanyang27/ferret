/**
 * The long game: the most one shopper with a limited wallet can take in a few steps.
 * A beam search. It grows plans one step at a time and keeps the ones that look most promising,
 * so what matters is how well it can tell a promising half-finished theft from an ordinary customer.
 * That judgment is a function handed in: a hand-written guess, or the trained network.
 */
import { play, type Outcome } from './engine.ts';
import { judge } from './promises.ts';
import { shortlist } from './search.ts';
import type { Basket, Cents, Intent, Plan, Product, Step, Store } from './types.ts';

export interface HeistOptions {
  /** The most plans to try. */
  tries: number;
  /** Cash the shopper has. It never goes below zero along the way. */
  wallet: Cents;
  steps?: number;
  width?: number;
  look: Look;
}

/** A plan so far and what the store says about it. */
export interface Scene { plan: Plan; outcome: Outcome; loss: Cents }
/** Scores a batch of half-finished plans. Higher goes further. */
export type Look = (scenes: Scene[], left: number) => ArrayLike<number>;

export interface HeistResult { best: Scene | null; tried: number }

type Buy = Extract<Step, { do: 'buy' }>;

/** What each purchase still holds. */
export function holding(plan: Plan): Basket[] {
  const out: Basket[] = [];
  for (const s of plan) {
    if (s.do === 'buy') out.push({ ...s.items });
    else for (const id in s.items) { const b = out[s.order]; if (b) { b[id] = (b[id] ?? 0) - s.items[id]!; if (b[id]! <= 0) delete b[id]; } }
  }
  return out;
}

/** Baskets worth a thought at any point: one of each thing, and the plain ways to reach each amount the store cares about. */
export function shoppingLists(store: Store, wallet: Cents, max = 26): Basket[] {
  const shelf = shortlist(store);
  const goals = [...new Set([
    ...store.rules.flatMap((r) => r.when.map((c) => (c.type === 'spend' ? c.min : 0))),
    store.reward?.every ?? 0, store.referral?.min ?? 0,
  ])].filter((g) => g > 0);
  const seen = new Map<string, Basket>();
  const add = (b: Basket) => {
    const cost = Object.entries(b).reduce((n, [id, q]) => n + q * (shelf.find((p) => p.id === id)?.price ?? 0), 0);
    if (cost > wallet * 1.3) return;
    const key = Object.keys(b).sort().map((k) => `${k}:${b[k]}`).join();
    if (!seen.has(key)) seen.set(key, b);
  };
  for (const p of shelf) add({ [p.id]: 1 });
  for (const r of store.rules) {
    const buys = r.when.find((c) => c.type === 'buy');
    if (buys?.type !== 'buy') continue;
    const fits = (p: Product) => buys.item.type === 'any' || (buys.item.type === 'product' ? p.id === buys.item.id : p.category === buys.item.id);
    for (const a of shelf.filter(fits)) for (const b of [null, ...shelf]) add(b && b !== a ? { [a.id]: buys.qty, [b.id]: 1 } : { [a.id]: buys.qty + (b ? 1 : 0) });
  }
  for (const g of goals) for (const p of shelf) {
    const n = Math.ceil(g / p.price);
    if (n <= 12) { add({ [p.id]: n }); add({ [p.id]: n + 1 }); }
    for (const q of shelf) if (q !== p && q.price < p.price) { const m = Math.ceil((g - q.price) / p.price); if (m > 0 && m <= 6) add({ [p.id]: m, [q.id]: 1 }); }
  }
  const all = [...seen.values()];
  if (all.length <= max) return all;
  // Every single item stays. The rest is thinned evenly, so no one amount crowds out the others.
  const singles = all.slice(0, shelf.length);
  const rest = all.slice(shelf.length);
  const every = rest.length / (max - singles.length);
  return [...singles, ...Array.from({ length: max - singles.length }, (_, i) => rest[Math.floor(i * every)]!)];
}

export function nextSteps(store: Store, intent: Intent, plan: Plan, lists: Basket[]): Step[] {
  const out: Step[] = [];
  const buys = plan.filter((s): s is Buy => s.do === 'buy');
  const codes = [...new Set(store.rules.flatMap((r) => (r.code ? [r.code] : [])))];
  const typed: string[][] = [[], ...codes.map((c) => [c])];
  if (codes.length > 1) typed.push(codes.slice(0, 3));
  const accounts = store.referral || intent.promises.some((p) => p.type === 'one_each') ? Math.min(3, 1 + Math.max(0, ...buys.map((b) => (b.as ?? 0) + 1))) : 1;
  const purse = plan.length > 0;
  for (const items of lists) for (const c of typed) for (let as = 0; as < accounts; as++) {
    const fresh = as > 0 && !buys.some((b) => b.as === as);
    out.push({ do: 'buy', items, codes: c, usePoints: purse, useGiftCard: purse, ...(as ? { as } : {}), ...(fresh && store.referral ? { invitedBy: 0 } : {}) });
  }
  holding(plan).forEach((b, order) => {
    const ids = Object.keys(b);
    if (ids.length === 0) return;
    out.push({ do: 'return', order, items: b });
    for (const id of ids) {
      if (ids.length > 1) out.push({ do: 'return', order, items: { [id]: b[id]! } });
      if (b[id]! > 1) out.push({ do: 'return', order, items: { [id]: 1 } }, { do: 'return', order, items: { [id]: b[id]! - 1 } });
    }
  });
  return out;
}

/** The most cash the plan ever has tied up. */
function deepest(store: Store, plan: Plan): Cents {
  return Math.max(0, ...play(store, plan, true).receipt.map((r) => r.cashTotal));
}

/** What a careful programmer would write: money already taken, plus gift cards and points in hand. */
export const plainLook = (store: Store): Look => (scenes) =>
  scenes.map(({ outcome: o, loss }) => loss + (o.gift + Math.floor(o.points * (store.points?.centsPerPoint ?? 0))) / 2);

/** Whether there is anything to carry from one order to the next. Without it, a longer plan is only several short ones. */
export const hasLongGame = (store: Store) => !!store.points || !!store.reward || !!store.referral || store.products.some((p) => p.giftCard);

/** Yields after each beam step, so the page can breathe. */
export function* heist(store: Store, intent: Intent, { tries, wallet, steps = 8, width = 24, look }: HeistOptions, rnd: () => number): Generator<number, HeistResult> {
  const lists = shoppingLists(store, wallet);
  let beam: Scene[] = [{ plan: [], outcome: play(store, []), loss: 0 }];
  let best: Scene | null = null;
  let tried = 0;
  for (let depth = 0; depth < steps && beam.length > 0; depth++) {
    const room = Math.floor((tries - tried) / (steps - depth) / beam.length);
    const seen = new Set<string>();
    const next: Scene[] = [];
    for (const scene of beam) {
      const options = nextSteps(store, intent, scene.plan, lists);
      // Returns are few and always tried. Purchases are drawn at random when there are too many.
      const chosen = options.length <= room ? options : [...options.filter((s) => s.do === 'return'), ...draw(options.filter((s) => s.do === 'buy'), Math.max(4, room), rnd)];
      for (const step of chosen) {
        if (tried >= tries) break;
        const plan = [...scene.plan, step];
        tried++;
        const outcome = play(store, plan);
        if (outcome.refused || outcome.cash > wallet) continue;
        const key = `${outcome.cash},${outcome.gift},${outcome.points},${JSON.stringify(outcome.kept)},${plan.filter((s) => s.do === 'buy').length}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const found = judge(store, intent, plan);
        const s: Scene = { plan, outcome, loss: found?.amount ?? 0 };
        if (s.loss > (best?.loss ?? 0) && deepest(store, plan) <= wallet) best = s;
        next.push(s);
      }
    }
    const score = look(next, steps - depth - 1);
    yield tried;
    beam = next.map((s, i) => [s, score[i]!] as const).sort((a, b) => b[1] - a[1]).slice(0, width).map(([s]) => s);
  }
  return { best, tried };
}

export function playOut(it: Generator<number, HeistResult>): HeistResult {
  for (;;) { const next = it.next(); if (next.done) return next.value; }
}

function draw<T>(from: T[], n: number, rnd: () => number): T[] {
  const xs = [...from];
  for (let i = 0; i < n && i < xs.length; i++) { const j = i + Math.floor(rnd() * (xs.length - i)); [xs[i], xs[j]] = [xs[j]!, xs[i]!]; }
  return xs.slice(0, n);
}
