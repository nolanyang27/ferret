/**
 * Decides whether a shopper plan broke something the owner asked for, and by how much.
 * The test is a replay: run the same plan again as if the returned items were never bought, or as if
 * the basket held no gift cards. Whatever the shopper saved over that clean run is money the store lost.
 */
import { play, type Outcome } from './engine.ts';
import { giftCards } from './shelf.ts';
import type { Basket, Cents, Intent, Plan, Promise_, Store } from './types.ts';

/** Smaller differences are rounding, not leaks. */
export const SMALLEST_LEAK: Cents = 100;

export interface Finding {
  promise: Promise_['type'];
  amount: Cents;
  netPaid: Cents;
  shouldPay: Cents;
  outcome: Outcome;
}

/** The same plan with every returned item taken out from the start. */
export function withoutReturned(plan: Plan): Plan {
  const buys: { items: Basket; step: Extract<Plan[number], { do: 'buy' }> }[] = [];
  for (const step of plan) {
    if (step.do === 'buy') buys.push({ items: { ...step.items }, step });
    else for (const [id, n] of Object.entries(step.items)) {
      const b = buys[step.order];
      if (b) b.items[id] = (b.items[id] ?? 0) - n;
    }
  }
  return buys.filter((b) => Object.values(b.items).some((n) => n > 0)).map((b) => ({ ...b.step, items: b.items }));
}

export function codeChoices(store: Store, max = 3): string[][] {
  const codes = [...new Set(store.rules.flatMap((r) => (r.code ? [r.code] : [])))].slice(0, 6);
  let sets: string[][] = [[]];
  for (const c of codes) sets = [...sets, ...sets.filter((s) => s.length < max).map((s) => [...s, c])];
  return sets;
}

/**
 * The least an honest shopper pays for the same goods: at each checkout they may leave out a code they typed, or keep their points.
 * Goes through the orders one by one and keeps whatever is cheapest so far, from two starting points: the plan as typed, and the plan
 * with each welcome code only where it really worked in `real`. After the second one no order depends on another, so nothing is missed.
 * `thanks` is what the real plan earned in reward cards. Money the store really kept earns them, even if the honest plan just misses one.
 */
function honestNet(store: Store, clean: Plan, real: Outcome, thanks = 0): Cents {
  const worth = (o: Outcome) => o.net - Math.max(0, thanks - o.thanks);
  const once = new Map(store.rules.flatMap((r) => (r.oncePerShopper && r.code ? [[r.code, r.id] as const] : [])));
  const orders = real.books.orders.filter((o) => o.kept.some((k) => k > 0));
  const settled = clean.map((s, i) => (s.do !== 'buy' ? s : { ...s, usePoints: false, codes: s.codes.filter((c) => !once.has(c) || (orders[i]?.priced.applied.some((r) => r.id === once.get(c)) ?? true)) }));
  return Math.min(honestFrom(store, clean, worth), honestFrom(store, settled, worth));
}

function honestFrom(store: Store, plan: Plan, worth: (o: Outcome) => Cents): Cents {
  // Points held back at one checkout get spent at the next, so holding on to all of them is tried as a whole.
  let best = plan;
  let now = play(store, plan);
  if (store.points && plan.some((s) => s.do === 'buy' && s.usePoints)) {
    const saver = plan.map((s) => (s.do === 'buy' ? { ...s, usePoints: false } : s));
    const o = play(store, saver);
    if (worth(o) < worth(now)) { best = saver; now = o; }
  }
  plan.forEach((step, i) => {
    if (step.do !== 'buy') return;
    // Leaving out a code that did nothing changes nothing, so only the ones that worked are tried without.
    const worked = new Set(now.books.orders[i]?.priced.applied.map((r) => r.code));
    const idle = step.codes.filter((c) => !worked.has(c));
    const codes = step.codes.filter((c) => worked.has(c)).reduce<string[][]>((sets, c) => [...sets, ...sets.map((s) => [...s, c])], [idle]);
    const mine = best[i]!;
    for (const usePoints of step.usePoints && store.points ? [true, false] : [false]) for (const typed of codes) {
      if (mine.do === 'buy' && usePoints === mine.usePoints && typed.length === mine.codes.length) continue;
      const o = play(store, best.map((s, j) => (j === i ? { ...step, codes: typed, usePoints } : s)));
      if (!o.refused && worth(o) < worth(now)) { now = o; best = best.map((s, j) => (j === i ? { ...step, codes: typed, usePoints } : s)); }
    }
  });
  return worth(now);
}

/** The same plan with no gift cards in any basket. They hold their value, so this should change nothing. */
export function withoutCards(store: Store, plan: Plan): Plan {
  const card = new Set(giftCards(store).map((p) => p.id));
  return plan
    .map((s) => ({ ...s, items: Object.fromEntries(Object.entries(s.items).filter(([id, n]) => n > 0 && !card.has(id))) }))
    .filter((s) => Object.keys(s.items).length > 0);
}

/** True when the very same shopping, step for step, costs less because gift cards were in the basket. */
export function cheaperWithCards(store: Store, plan: Plan): boolean {
  const kept = withoutReturned(plan);
  const o = play(store, kept);
  const bare = play(store, withoutCards(store, kept));
  return !o.refused && !bare.refused && bare.net > o.net;
}

/** The orders that still hold something once the gift cards are out. */
const withoutEmpty = (o: Outcome, store: Store): Outcome => {
  const card = new Set(giftCards(store));
  return { ...o, books: { ...o.books, orders: o.books.orders.filter((x) => x.priced.lines.some((l) => !card.has(l.product))) } };
};

/** The same shopping done by one person with one account, as an honest shopper would. */
function withOneAccount(plan: Plan): Plan {
  return plan.map((s) => {
    if (s.do !== 'buy' || s.friend) return s;
    const { as: _as, invitedBy: _by, ...rest } = s;
    return rest;
  });
}
const twoAccounts = (plan: Plan) => plan.some((s) => s.do === 'buy' && !s.friend && (s.as ?? 0) > 0);

/** `smallest` is the least worth calling a leak. The Cashier passes 1 cent, to be strict about who counts as normal. */
export function judge(store: Store, intent: Intent, plan: Plan, smallest = intent.smallest ?? SMALLEST_LEAK): Finding | null {
  const outcome = play(store, plan);
  if (outcome.refused) return null;
  let worst: Finding | null = null;
  const consider = (promise: Promise_['type'], netPaid: Cents, shouldPay: Cents) => {
    const amount = shouldPay - netPaid;
    if (amount >= smallest && amount > (worst?.amount ?? 0)) worst = { promise, amount, netPaid, shouldPay, outcome };
  };

  const returned = plan.some((s) => s.do === 'return');
  const clean = returned ? withoutReturned(plan) : plan;
  const cleaned = returned ? play(store, clean) : outcome;
  const cleanNet = cleaned.net;
  // Deals the owner lets shoppers keep after a return count as if they had been paid for.
  const kept = returned ? intent.promises.flatMap((p) => (p.type === 'earned_after_return' ? p.except : [])) : [];
  const excused = kept.length > 0 ? play({ ...store, guards: [...store.guards, ...kept.map((rule) => ({ type: 'recheck' as const, rule }))] }, plan) : null;

  for (const p of intent.promises) {
    if (p.type === 'earned_after_return') {
      if (!returned) continue;
      const net = Math.max(outcome.net, excused?.net ?? -Infinity);
      // The honest price is slow to work out and can only be lower, so it waits until there is something to doubt.
      if (cleanNet - Math.max(0, outcome.thanks - cleaned.thanks) - net >= smallest) consider(p.type, net, honestNet(store, clean, outcome, outcome.thanks));
    } else if (p.type === 'no_free_money') {
      consider(p.type, outcome.net, 0);
      if (giftCards(store).some((x) => clean.some((s) => (s.items[x.id] ?? 0) > 0))) {
        // The same goods without the cards, bought as cheaply as an honest shopper could.
        const goods = withoutCards(store, clean);
        if (play(store, goods).net - cleanNet >= smallest) consider(p.type, cleanNet, honestNet(store, goods, withoutEmpty(cleaned, store)));
      }
    } else if (p.type === 'one_each') {
      if (!twoAccounts(clean)) continue;
      const alone = withOneAccount(clean);
      if (play(store, alone).net - cleanNet >= smallest) consider(p.type, cleanNet, honestNet(store, alone, play(store, alone)));
    } else {
      const least = (list: Cents) => Math.ceil((list * (100 - p.percent)) / 100);
      for (const [i, o] of outcome.orders.entries()) {
        consider(p.type, o.paid, least(o.list));
        // What is left after a return is held to the same limit, or sending things back would be a way around it.
        if (o.after) consider(p.type, Math.max(o.after.paid, excused?.orders[i]?.after?.paid ?? 0), least(o.after.list));
      }
    }
  }
  return worst;
}
