/** Turns a raw finding into something a person can read: the shortest plan, the rules to blame, one sentence. */
import { play } from './engine.ts';
import { money } from './language.ts';
import { judge, SMALLEST_LEAK, withoutReturned, type Finding } from './promises.ts';
import { counted, giftCards, inBasket } from './shelf.ts';
import type { Basket, Intent, Leak, Plan, Store } from './types.ts';

const units = (plan: Plan) => plan.reduce((n, s) => n + (s.do === 'buy' ? Object.values(s.items).reduce((a, b) => a + b, 0) : 0), 0);
const codes = (plan: Plan) => plan.reduce((n, s) => n + (s.do === 'buy' ? s.codes.length : 0), 0);
/** Loss for each item handled, so doing the same theft twice scores no better. Extra steps and codes have to pay for themselves. */
export const perUnit = (plan: Plan, amount: number) => (amount / Math.max(1, units(plan))) * 0.8 ** plan.length * 0.95 ** codes(plan);

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** The same thing with nothing sent back, then every plan that is one item, one code or one step smaller. */
function* smaller(plan: Plan): Generator<Plan> {
  if (plan.some((s) => s.do === 'return')) {
    const straight = withoutReturned(plan);
    if (straight.length) yield straight;
  }
  const common = plan.flatMap((s) => Object.values(s.items)).reduce(gcd, 0);
  if (common > 1) yield plan.map((s) => ({ ...s, items: Object.fromEntries(Object.entries(s.items).map(([id, n]) => [id, n / common])) }));
  for (let i = plan.length - 1; i >= 0; i--) {
    const step = plan[i]!;
    if (step.do === 'return') yield plan.filter((_, j) => j !== i);
    else {
      const nth = plan.slice(0, i).filter((s) => s.do === 'buy').length;
      const rest = plan.filter((s, j) => j !== i && !(s.do === 'return' && s.order === nth));
      if (rest.length) yield rest.map((s) => (s.do === 'return' && s.order > nth ? { ...s, order: s.order - 1 } : s));
    }
  }
  for (const [i, step] of plan.entries()) {
    const swap = (s: Plan[number]) => plan.map((x, j) => (j === i ? s : x));
    for (const [id, n] of Object.entries(step.items)) {
      const items: Basket = { ...step.items };
      if (n > 1) items[id] = n - 1;
      else delete items[id];
      if (Object.keys(items).length) yield swap({ ...step, items });
    }
    if (step.do === 'buy') {
      for (const c of step.codes) yield swap({ ...step, codes: step.codes.filter((x) => x !== c) });
      if (step.usePoints) yield swap({ ...step, usePoints: false });
      if (step.useGiftCard) yield swap({ ...step, useGiftCard: false });
    }
  }
}

export function shrink(store: Store, intent: Intent, plan: Plan, found: Finding): { plan: Plan; found: Finding } {
  for (let again = true; again; ) {
    again = false;
    for (const p of smaller(plan)) {
      const f = judge(store, intent, p);
      // A smaller plan that takes at least as much is the better example, even if it breaks another promise.
      if (f && (f.promise === found.promise ? perUnit(p, f.amount) >= perUnit(plan, found.amount) : f.amount >= found.amount)) {
        plan = p;
        found = f;
        again = true;
        break;
      }
    }
  }
  return { plan, found };
}

/** Rules that make the leak smaller when they are switched off. */
export function blame(store: Store, intent: Intent, plan: Plan, found: Finding): string[] {
  return found.outcome.rulesUsed.filter((id) => {
    const f = judge({ ...store, rules: store.rules.filter((r) => r.id !== id), guards: store.guards.filter((g) => !('rule' in g && g.rule === id)) }, intent, plan);
    return !f || f.promise !== found.promise || f.amount < found.amount;
  });
}

const names = (b: Basket, store: Store, cards: boolean) =>
  inBasket(store, b).filter((p) => !!p.giftCard === cards).map((p) => counted(b[p.id]!, p.name)).join(' and ');

function sentence(store: Store, f: Finding, plan: Plan): string {
  const goods = names(f.outcome.kept, store, false);
  if (f.promise === 'no_free_money') {
    const face = giftCards(store).reduce((n, p) => n + (f.outcome.kept[p.id] ?? 0) * p.price, 0);
    if (face > 0 && plan.length === 1) return `Get ${money(face)} in gift cards for ${money(face - f.amount)}${goods ? ` by adding them to ${goods}` : ''}`;
    return `Walk out ${money(f.amount)} richer${goods ? `, with ${goods}` : ''}`;
  }
  if (!goods) return `Walk out ${money(f.amount)} better off after the return`;
  if (f.netPaid < 0) return `Keep ${goods} and get paid ${money(-f.netPaid)}`;
  return `Keep ${goods} for ${money(f.netPaid)}${f.netPaid === 0 ? '' : ` instead of ${money(f.shouldPay)}`}`;
}

/** What to hold a store to when the question is whether this leak still works. */
export const terms = (intent: Intent, l: Leak): Intent => (l.smallest ? { ...intent, smallest: l.smallest } : intent);

export function describeLeak(store: Store, intent: Intent, rawPlan: Plan, raw: Finding, foundBy: Leak['foundBy']): Leak {
  const { plan, found } = shrink(store, intent, rawPlan, raw);
  const rules = blame(store, intent, plan, found);
  const cards = plan.some((s) => s.do === 'buy' && giftCards(store).some((p) => (s.items[p.id] ?? 0) > 0));
  const points = plan.some((s) => s.do === 'buy' && s.usePoints);
  const contradiction = found.promise === 'max_off' && plan.length === 1 && rules.length <= 1;
  return {
    // The owner's own rule at odds with their limit is a different thing from a trick that uses the same rule.
    id: [found.promise, contradiction ? 'plain' : '', ...[...rules].sort(), cards ? 'cards' : '', points ? 'points' : ''].filter(Boolean).join('+'),
    promise: found.promise,
    amount: found.amount,
    plan,
    receipt: play(store, plan, true).receipt,
    kept: found.outcome.kept,
    netPaid: found.netPaid,
    shouldPay: found.shouldPay,
    rules,
    headline: sentence(store, found, plan),
    foundBy,
    contradiction,
    ...(intent.smallest && found.amount < SMALLEST_LEAK ? { smallest: intent.smallest } : {}),
  };
}
