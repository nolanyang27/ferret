/**
 * Decides whether a shopper plan broke something the owner asked for, and by how much.
 * The test is a replay: run the same plan again as if the returned items were never bought, or as if
 * the basket held no gift cards. Whatever the shopper saved over that clean run is money the store lost.
 */
import { play, type Outcome } from './engine.ts';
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

/** The same plan with no gift cards in any basket. They hold their value, so this should change nothing. */
function withoutCards(store: Store, plan: Plan): Plan {
  const card = new Set(store.products.filter((p) => p.giftCard).map((p) => p.id));
  return plan
    .map((s) => ({ ...s, items: Object.fromEntries(Object.entries(s.items).filter(([id]) => !card.has(id))) }))
    .filter((s) => Object.keys(s.items).length > 0);
}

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
  const cleanNet = returned ? play(store, clean).net : outcome.net;

  for (const p of intent.promises) {
    if (p.type === 'earned_after_return') {
      if (!returned) continue;
      let net = outcome.net;
      if (p.except.length > 0) {
        // Deals the owner lets go count as if they had been paid for.
        const lenient = { ...store, guards: [...store.guards, ...p.except.map((rule) => ({ type: 'recheck' as const, rule }))] };
        net = Math.max(net, play(lenient, plan).net);
      }
      consider(p.type, net, cleanNet);
    } else if (p.type === 'no_free_money') {
      consider(p.type, outcome.net, 0);
      if (store.products.some((x) => x.giftCard && clean.some((s) => (s.items[x.id] ?? 0) > 0))) {
        consider(p.type, cleanNet, play(store, withoutCards(store, clean)).net);
      }
    } else {
      for (const o of outcome.orders) consider(p.type, o.paid, Math.ceil((o.list * (100 - p.percent)) / 100));
    }
  }
  return worst;
}
