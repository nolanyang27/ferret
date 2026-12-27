/**
 * Decides whether a shopper plan broke something the owner asked for, and by how much.
 * The test for returns is a replay: run the same plan again as if the returned items were never bought.
 * Whatever the shopper saved over that clean run is money the store lost.
 */
import { play, type Outcome } from './engine.ts';
import type { Basket, Cents, Intent, Plan, Promise_, Store } from './types.ts';

/** Smaller differences are rounding, not leaks. */
export const SMALLEST_LEAK: Cents = 50;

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

/** The least an honest shopper could have paid for the same goods, trying every set of codes. */
function cleanNet(store: Store, plan: Plan, stopBelow: Cents): Cents {
  const clean = withoutReturned(plan);
  if (clean.length === 0) return 0;
  let best = play(store, clean).net;
  if (best <= stopBelow) return best;
  for (const codes of codeChoices(store)) {
    best = Math.min(best, play(store, clean.map((s) => (s.do === 'buy' ? { ...s, codes } : s))).net);
    if (best <= stopBelow) break;
  }
  return best;
}

export function judge(store: Store, intent: Intent, plan: Plan): Finding | null {
  const outcome = play(store, plan);
  if (outcome.refused) return null;
  let worst: Finding | null = null;
  const consider = (promise: Promise_['type'], netPaid: Cents, shouldPay: Cents) => {
    const amount = shouldPay - netPaid;
    if (amount >= SMALLEST_LEAK && amount > (worst?.amount ?? 0)) worst = { promise, amount, netPaid, shouldPay, outcome };
  };

  for (const p of intent.promises) {
    if (p.type === 'earned_after_return') {
      if (!plan.some((s) => s.do === 'return')) continue;
      let net = outcome.net;
      if (p.except.length > 0) {
        // Deals the owner lets go count as if they had been paid for.
        const lenient = { ...store, guards: [...store.guards, ...p.except.map((rule) => ({ type: 'recheck' as const, rule }))] };
        net = Math.max(net, play(lenient, plan).net);
      }
      consider(p.type, net, cleanNet(store, plan, net + SMALLEST_LEAK - 1));
    } else if (p.type === 'no_free_money') {
      consider(p.type, outcome.net, 0);
      consider(p.type, -outcome.cardGain, 0);
    } else {
      const list = store.products.reduce((n, x) => n + (x.giftCard ? 0 : (outcome.kept[x.id] ?? 0) * x.price), 0);
      if (list > 0) {
        const goods = outcome.net + Math.floor(outcome.points * (store.points?.centsPerPoint ?? 0)) + outcome.cardOff - outcome.shippingPaid;
        consider(p.type, goods, Math.ceil((list * (100 - p.percent)) / 100));
      }
    }
  }
  return worst;
}
