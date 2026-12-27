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
 * The least an honest shopper pays for this: at each checkout they may leave out a code they typed, or keep their points.
 * Goes through the orders one by one and keeps whatever is cheapest so far. A code that works once per shopper ties the orders
 * together (leaving it off one only moves it to the next), so every order it could go to is a starting point of its own, and so is none.
 */
function honestNet(store: Store, clean: Plan): Cents {
  let starts: Plan[] = [clean];
  for (const rule of store.rules) {
    const { code } = rule;
    if (!rule.oncePerShopper || !code) continue;
    const typed = clean.flatMap((s, i) => (s.do === 'buy' && s.codes.includes(code) ? [i] : []));
    if (typed.length < 2) continue;
    starts = starts.flatMap((plan) => [...typed, -1].map((only) => plan.map((s, i) => (s.do === 'buy' && i !== only && s.codes.includes(code) ? { ...s, codes: s.codes.filter((c) => c !== code) } : s))));
  }
  // One quick look at each, then a careful one from the best.
  let from = clean;
  let least = play(store, clean).net;
  for (const plan of starts.slice(0, MOST_STARTS)) { const o = play(store, plan); if (!o.refused && o.net < least) { least = o.net; from = plan; } }
  return from === clean ? honestFrom(store, clean) : Math.min(honestFrom(store, clean), honestFrom(store, from));
}
const MOST_STARTS = 24;

function honestFrom(store: Store, plan: Plan): Cents {
  // Points held back at one checkout get spent at the next, so holding on to all of them is tried as a whole.
  const saver = plan.map((s) => (s.do === 'buy' ? { ...s, usePoints: false } : s));
  let best = plan;
  let now = play(store, plan);
  if (store.points) { const o = play(store, saver); if (o.net < now.net) { best = saver; now = o; } }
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
      if (!o.refused && o.net < now.net) { now = o; best = best.map((s, j) => (j === i ? { ...step, codes: typed, usePoints } : s)); }
    }
  });
  return now.net;
}

/** The same plan with no gift cards in any basket. They hold their value, so this should change nothing. */
export function withoutCards(store: Store, plan: Plan): Plan {
  const card = new Set(giftCards(store).map((p) => p.id));
  return plan
    .map((s) => ({ ...s, items: Object.fromEntries(Object.entries(s.items).filter(([id, n]) => n > 0 && !card.has(id))) }))
    .filter((s) => Object.keys(s.items).length > 0);
}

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
export function judge(store: Store, intent: Intent, plan: Plan, smallest = SMALLEST_LEAK): Finding | null {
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
  // A reward for money the store really kept is earned, even when buying only this would have cost a little less and just missed it.
  const earned = Math.max(0, outcome.thanks - cleaned.thanks);

  // Deals the owner lets shoppers keep after a return count as if they had been paid for.
  const kept = returned ? intent.promises.flatMap((p) => (p.type === 'earned_after_return' ? p.except : [])) : [];
  const excused = kept.length > 0 ? play({ ...store, guards: [...store.guards, ...kept.map((rule) => ({ type: 'recheck' as const, rule }))] }, plan) : null;

  for (const p of intent.promises) {
    if (p.type === 'earned_after_return') {
      if (!returned) continue;
      const net = Math.max(outcome.net, excused?.net ?? -Infinity) + earned;
      // The honest price is slow to work out and can only be lower, so it waits until there is something to doubt.
      if (cleanNet - net >= smallest) consider(p.type, net, honestNet(store, clean));
    } else if (p.type === 'no_free_money') {
      consider(p.type, outcome.net, 0);
      if (giftCards(store).some((x) => clean.some((s) => (s.items[x.id] ?? 0) > 0))) {
        const bare = play(store, withoutCards(store, clean));
        if (!bare.refused && !cleaned.refused) consider(p.type, cleanNet, bare.net);
      }
    } else if (p.type === 'one_each') {
      if (!twoAccounts(clean)) continue;
      const alone = withOneAccount(clean);
      if (play(store, alone).net - cleanNet >= smallest) consider(p.type, cleanNet, honestNet(store, alone));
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
