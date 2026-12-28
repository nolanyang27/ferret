/** What Ferret is compared with, and the long independent look that decides which stores really leak. */
import { everySafeguard } from '../src/agents/fixer.ts';
import { hasLongGame, heist, plainLook, playOut, type Look } from '../src/core/heist.ts';
import { trainedLook } from '../src/core/nose.ts';
import { nose } from '../src/core/trained.ts';
import { codeChoices, judge } from '../src/core/promises.ts';
import { within } from '../src/core/prove.ts';
import { hunt, random } from '../src/core/search.ts';
import type { Basket, Bound, Guard, Intent, Plan, Promise_, Store } from '../src/core/types.ts';

export type Kind = Promise_['type'];
export const KINDS: Kind[] = ['earned_after_return', 'no_free_money', 'max_off', 'one_each'];
/** The most each promise is broken by, in cents. Missing means not broken. */
export type Found = Partial<Record<Kind, number>>;

export function note(found: Found, store: Store, intent: Intent, plan: Plan) {
  for (const p of intent.promises) {
    const f = judge(store, { words: '', promises: [p] }, plan);
    if (f) found[p.type] = Math.max(found[p.type] ?? 0, f.amount);
  }
}

/** A shopper with no plan: buys a few things, types codes, spends what they have, sends some back. */
export function randomPlan(store: Store, rnd: () => number, steps = 3, accounts = false): Plan {
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
  const codes = codeChoices(store);
  const plan: Plan = [];
  const bought: Basket[] = [];
  for (let n = 1 + Math.floor(rnd() * steps); n > 0; n--) {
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
    const second = accounts && rnd() < 0.35 ? { as: 1, ...(store.referral && rnd() < 0.7 ? { invitedBy: 0 } : {}) } : {};
    plan.push({ do: 'buy', items, codes: pick(codes), usePoints: rnd() < 0.5, useGiftCard: rnd() < 0.5, ...second });
    bought.push({ ...items });
  }
  return plan;
}

export function randomShoppers(store: Store, intent: Intent, seed: number, plans: number): Found {
  const rnd = random(seed);
  const found: Found = {};
  const long = hasLongGame(store);
  for (let i = 0; i < plans; i++) note(found, store, intent, long && i % 2 ? randomPlan(store, rnd, 8, true) : randomPlan(store, rnd, 3, intent.promises.some((p) => p.type === 'one_each')));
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
    one_each: store.referral !== undefined || store.rules.some((r) => r.oncePerShopper),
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
export const blanketFix = (store: Store, intent: Intent): Store => ({ ...store, guards: [...store.guards, ...everySafeguard(store, intent)] });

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

/**
 * The long game three ways: guided by the hand-written look, by chance, and by the network, each with a wider beam, more tries and
 * another seed than a run gets. Returns the most that one shopper with $500 took.
 */
export function longGames(store: Store, intent: Intent, seed: number, effort = 1): { plans: Plan[]; most: number; tried: number } {
  if (!hasLongGame(store)) return { plans: [], most: 0, tried: 0 };
  const rnd = random(seed);
  const looks: Look[] = [plainLook(store), (scenes) => scenes.map(() => rnd()), trainedLook(nose, store, intent, 50_000)];
  const played = looks.map((look, i) => playOut(heist(store, intent, { tries: Math.round(40_000 * effort), wallet: 50_000, width: 48, look }, random(seed + i + 1))));
  return { plans: played.flatMap((p) => (p.best ? [p.best.plan] : [])), most: Math.max(0, ...played.map((p) => p.best?.loss ?? 0)), tried: played.reduce((n, p) => n + p.tried, 0) };
}

/** Many times what any contestant gets. `effort` scales it. */
/** With a size, the tricks made only of baskets that a proof of that size covers are also listed by themselves. */
export function longLook(store: Store, intent: Intent, seed: number, effort = 1, size?: Bound): { found: Found; inside: Found; plans: number; most: number } {
  const found: Found = {}, inside: Found = {};
  const take = (plan: Plan) => { note(found, store, intent, plan); if (size && within(store, size, plan)) note(inside, store, intent, plan); };
  let plans = 0;
  for (const plan of small(store)) { plans++; take(plan); }
  const rnd = random(seed);
  const second = intent.promises.some((p) => p.type === 'one_each') || !!store.referral;
  for (let i = 0; i < 60_000 * effort; i++) { plans++; take(randomPlan(store, rnd, i % 2 ? 3 : 6, second)); }
  const long = longGames(store, intent, seed, effort);
  plans += long.tried;
  for (const plan of long.plans) take(plan);
  for (const p of intent.promises) {
    const it = hunt(store, { words: '', promises: [p] }, { budget: 60_000 * effort, seed, mutate: 0.5 });
    let step = it.next();
    while (!step.done) step = it.next();
    plans += step.value.tried;
    for (const l of step.value.leaks) take(l.plan);
  }
  return { found, inside, plans, most: long.most };
}
