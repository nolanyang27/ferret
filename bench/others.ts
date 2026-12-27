/** What Ferret is compared with, and the long independent look that decides which stores really leak. */
import { codeChoices, judge } from '../src/core/promises.ts';
import { hunt, random } from '../src/core/search.ts';
import type { Basket, Guard, Intent, Plan, Promise_, Store } from '../src/core/types.ts';

export type Kind = Promise_['type'];
export const KINDS: Kind[] = ['earned_after_return', 'no_free_money', 'max_off'];
/** The most each promise is broken by, in cents. Missing means not broken. */
export type Found = Partial<Record<Kind, number>>;

export function note(found: Found, store: Store, intent: Intent, plan: Plan) {
  for (const p of intent.promises) {
    const f = judge(store, { words: '', promises: [p] }, plan);
    if (f) found[p.type] = Math.max(found[p.type] ?? 0, f.amount);
  }
}

/** A shopper with no plan: buys a few things, types codes, spends what they have, sends some back. */
export function randomPlan(store: Store, rnd: () => number): Plan {
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
  const codes = codeChoices(store);
  const plan: Plan = [];
  const bought: Basket[] = [];
  for (let n = 1 + Math.floor(rnd() * 3); n > 0; n--) {
    if (bought.length && rnd() < 0.5) {
      const order = Math.floor(rnd() * bought.length);
      const left = Object.entries(bought[order]!).filter(([, q]) => q > 0);
      if (left.length) {
        const [id, q] = pick(left);
        const qty = 1 + Math.floor(rnd() * q);
        plan.push({ do: 'return', order, items: { [id]: qty } });
        bought[order]![id]! -= qty;
        continue;
      }
    }
    const items: Basket = {};
    for (let k = 1 + Math.floor(rnd() * 4); k > 0; k--) { const p = pick(store.products); items[p.id] = (items[p.id] ?? 0) + 1; }
    plan.push({ do: 'buy', items, codes: pick(codes), usePoints: rnd() < 0.5, useGiftCard: rnd() < 0.5 });
    bought.push({ ...items });
  }
  return plan;
}

export function randomShoppers(store: Store, intent: Intent, seed: number, plans: number): Found {
  const rnd = random(seed);
  const found: Found = {};
  for (let i = 0; i < plans; i++) note(found, store, intent, randomPlan(store, rnd));
  return found;
}

/**
 * What a careful person could tick off by reading the rules, with no testing:
 * a deal that can be un-earned, a discount that reaches gift cards or points, deals that add up past the limit.
 */
export function checklist(store: Store, intent: Intent): Record<Kind, boolean> {
  const conditional = store.rules.some((r) => r.when.length > 0);
  const cards = store.products.some((p) => p.giftCard);
  const wide = store.rules.some((r) => (r.then.type === 'percent' && r.then.on.type === 'any') || r.then.type === 'amount');
  const limit = intent.promises.find((p) => p.type === 'max_off')?.percent ?? 100;
  let left = 1;
  for (const r of store.rules) {
    if (r.then.type === 'percent') left *= 1 - r.then.off / 100;
    const spend = r.when.find((c) => c.type === 'spend');
    if (r.then.type === 'amount' && spend) left *= 1 - r.then.off / spend.min;
  }
  return {
    earned_after_return: conditional || (store.points !== undefined && !store.points.takenBackOnReturn),
    no_free_money: (cards && wide) || (store.points !== undefined && !store.points.takenBackOnReturn),
    max_off: (1 - left) * 100 > limit,
  };
}

/** The standard remedy for each box ticked, put on every rule it could touch. No testing, no second look. */
export function paperFix(store: Store, intent: Intent): Store {
  const ticked = checklist(store, intent);
  const guards: Guard[] = [];
  if (ticked.earned_after_return) guards.push(...store.rules.filter((r) => r.when.length > 0).map((r) => ({ type: 'recheck' as const, rule: r.id })));
  if (ticked.no_free_money) {
    if (store.products.some((p) => p.giftCard)) guards.push(...store.rules.map((r) => ({ type: 'skip_gift_cards' as const, rule: r.id })));
    if (store.points) guards.push({ type: 'points_settle' });
  }
  if (ticked.max_off) store.rules.forEach((a, i) => store.rules.slice(i + 1).forEach((b) => guards.push({ type: 'no_combine', rules: [a.id, b.id] })));
  return { ...store, guards: [...store.guards, ...guards] };
}

/**
 * Every safeguard Ferret can write that needs no choice, on every rule, with a cap at the owner's limit. No search and no agents.
 * Added after the locked test, when a review asked how far that gets. It leaves out only what would change a sale by itself:
 * stopping two deals from combining, and refusing to take gift cards back.
 */
export function blanketFix(store: Store, intent: Intent): Store {
  const cards = store.products.some((p) => p.giftCard);
  const limit = intent.promises.find((p) => p.type === 'max_off');
  const each = (type: 'recheck' | 'refund_must_cover' | 'skip_gift_cards') => store.rules.map((r) => ({ type, rule: r.id }));
  const guards: Guard[] = [
    ...each('recheck'), ...each('refund_must_cover'),
    ...(cards ? [...each('skip_gift_cards'), { type: 'gift_cards_no_points' as const }] : []),
    ...(store.points ? [{ type: 'points_settle' as const }] : []),
    ...(limit ? [{ type: 'cap' as const, percent: limit.percent }] : []),
  ];
  return { ...store, guards: [...store.guards, ...guards] };
}

/** Everything small, in order, with no cleverness: up to three items (or a stack of one plus one), every code, every way to send it back. */
export function* small(store: Store): Generator<Plan> {
  const p = store.products;
  const baskets: Basket[] = [];
  const add = (...ids: string[]) => { const b: Basket = {}; for (const id of ids) b[id] = (b[id] ?? 0) + 1; baskets.push(b); };
  for (let i = 0; i < p.length; i++) {
    add(p[i]!.id);
    for (let j = i; j < p.length; j++) { add(p[i]!.id, p[j]!.id); for (let k = j; k < p.length; k++) add(p[i]!.id, p[j]!.id, p[k]!.id); }
    for (let n = 3; n <= 12; n++) { baskets.push({ [p[i]!.id]: n }); for (const q of p) if (q !== p[i]) baskets.push({ [p[i]!.id]: n, [q.id]: 1 }); }
  }
  for (const items of baskets) for (const codes of codeChoices(store)) {
    const buy = { do: 'buy' as const, items, codes, usePoints: false, useGiftCard: false };
    yield [buy];
    let backs: Basket[] = [{}];
    for (const [id, q] of Object.entries(items)) backs = backs.flatMap((b) => [...new Set([0, 1, q - 1, q])].map((n) => (n > 0 ? { ...b, [id]: n } : b)));
    for (const back of backs) if (Object.keys(back).length) yield [buy, { do: 'return', order: 0, items: back }];
  }
}

/** Many times what any contestant gets. `effort` scales it. */
export function longLook(store: Store, intent: Intent, seed: number, effort = 1): { found: Found; plans: number } {
  const found: Found = {};
  let plans = 0;
  for (const plan of small(store)) { plans++; note(found, store, intent, plan); }
  const rnd = random(seed);
  for (let i = 0; i < 60_000 * effort; i++) { plans++; note(found, store, intent, randomPlan(store, rnd)); }
  for (const p of intent.promises) {
    const it = hunt(store, { words: '', promises: [p] }, { budget: 60_000 * effort, seed, mutate: 0.5 });
    let step = it.next();
    while (!step.done) step = it.next();
    plans += step.value.tried;
    for (const l of step.value.leaks) note(found, store, intent, l.plan);
  }
  return { found, plans };
}
