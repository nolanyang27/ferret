/**
 * The built-in Fixer. Given one leak, it writes the guards that could stop it, simplest first,
 * and keeps those that stop this exact trick. Whether they are good enough is for the Auditor
 * and the Cashier to say.
 */
import { judge } from '../core/promises.ts';
import { giftCards } from '../core/shelf.ts';
import type { Guard, Intent, Leak, Store } from '../core/types.ts';

export interface Candidate { guards: Guard[]; why: string }

const key = (g: Guard) => JSON.stringify(g);

export const just = (intent: Intent, promise: Leak['promise']): Intent => ({ words: '', promises: intent.promises.filter((p) => p.type === promise) });

export function candidateFixes(store: Store, intent: Intent, leak: Pick<Leak, 'plan' | 'rules' | 'promise'>, max = 24): Candidate[] {
  const { plan, rules } = leak;
  const buys = plan.filter((s) => s.do === 'buy');
  const returns = plan.some((s) => s.do === 'return');
  const cards = buys.some((s) => giftCards(store).some((p) => (s.items[p.id] ?? 0) > 0));
  const limit = intent.promises.find((p) => p.type === 'max_off');

  const singles: Guard[] = [];
  if (returns) for (const rule of rules) singles.push({ type: 'recheck', rule });
  if (cards) for (const rule of rules) singles.push({ type: 'skip_gift_cards', rule });
  if (store.points) singles.push({ type: 'points_settle' }, { type: 'gift_cards_no_points' });
  rules.forEach((a, i) => rules.slice(i + 1).forEach((b) => singles.push({ type: 'no_combine', rules: [a, b] })));
  if (limit && leak.promise === 'max_off') singles.push({ type: 'cap', percent: limit.percent });
  if (returns) for (const rule of rules) singles.push({ type: 'refund_must_cover', rule });
  if (cards && returns) singles.push({ type: 'gift_cards_final' });

  const have = new Set(store.guards.map(key));
  const fresh = singles.filter((g) => !have.has(key(g)));
  // Only the promise this trick was caught breaking. Anything else the same order does is a leak of its own, with its own turn.
  const only = just(intent, leak.promise);
  const stops = (guards: Guard[]) => judge({ ...store, guards: [...store.guards, ...guards] }, only, plan) === null;

  const sets: Guard[][] = fresh.map((g) => [g]);
  fresh.forEach((a, i) => fresh.slice(i + 1).forEach((b) => sets.push([a, b])));
  for (const type of ['recheck', 'skip_gift_cards'] as const) {
    const all = fresh.filter((g) => g.type === type);
    if (all.length > 2) sets.push(all);
  }
  const good: Guard[][] = [];
  for (const set of sets) {
    if (good.length >= max) break;
    // A longer fix that contains a shorter working one adds nothing.
    if (set.length > 1 && good.some((g) => g.every((x) => set.includes(x)) && g.length === 1) && good.length >= 6) continue;
    if (stops(set)) good.push(set);
  }
  const built = buildUp(store, only, plan, fresh);
  if (built && built.length > 2) good.push(built);
  return good.map((guards) => ({ guards, why: guards.map(reason).join(' ') }));
}

/**
 * Every safeguard that needs no choice, on every rule, with a cap at the owner's limit. It leaves out what would change a sale
 * by itself: stopping two deals from combining, and refusing to take gift cards back.
 */
export function everySafeguard(store: Store, intent: Intent): Guard[] {
  const cards = giftCards(store).length > 0;
  const limit = intent.promises.find((p) => p.type === 'max_off');
  const each = (type: 'recheck' | 'refund_must_cover' | 'skip_gift_cards') => store.rules.map((r) => ({ type, rule: r.id }));
  return [
    ...each('recheck'), ...each('refund_must_cover'),
    ...(cards ? [...each('skip_gift_cards'), { type: 'gift_cards_no_points' as const }] : []),
    ...(cards && (store.points || store.reward || store.referral) ? [{ type: 'cards_cost_money' as const }] : []),
    ...(store.points ? [{ type: 'points_settle' as const }] : []),
    ...(store.reward || store.referral ? [{ type: 'thanks_settle' as const }] : []),
    ...(cards && (store.reward || store.referral) ? [{ type: 'gift_cards_no_thanks' as const }] : []),
    ...(store.referral || intent.promises.some((p) => p.type === 'one_each') ? [{ type: 'one_card_one_shopper' as const }] : []),
    ...(limit ? [{ type: 'cap' as const, percent: limit.percent }] : []),
  ];
}

/** For a trick that leans on several rules at once: keep adding the guard that helps most, then drop any that turn out spare. */
function buildUp(store: Store, intent: Intent, plan: Leak['plan'], choices: Guard[]): Guard[] | null {
  const loss = (guards: Guard[]) => judge({ ...store, guards: [...store.guards, ...guards] }, intent, plan)?.amount ?? 0;
  let picked: Guard[] = [];
  for (let now = loss([]); now > 0; ) {
    const next = choices.filter((g) => !picked.includes(g)).map((g) => ({ g, left: loss([...picked, g]) })).sort((a, b) => a.left - b.left)[0];
    if (!next || next.left >= now) return null;
    picked.push(next.g);
    now = next.left;
  }
  for (const g of picked) if (loss(picked.filter((x) => x !== g)) === 0) picked = picked.filter((x) => x !== g);
  return picked;
}

function reason(g: Guard): string {
  switch (g.type) {
    case 'recheck': return 'The deal is only worth keeping if what is left still earns it.';
    case 'refund_must_cover': return 'Sometimes the refund is smaller than the deal it breaks, so that return has to wait for the rest.';
    case 'skip_gift_cards': return 'A gift card is money, and money should not be on sale.';
    case 'no_combine': return 'Each deal is fine alone. Together they go too deep.';
    case 'cap': return 'Deals may stack, but only down to the limit the owner set.';
    case 'gift_cards_final': return 'A gift card that can be returned can be used to reach a deal and then handed back.';
    case 'gift_cards_no_points': return 'Points are earned when the card is spent, not twice.';
    case 'points_settle': return 'Points spent before a return were never really earned. If the refund is too small to cover them, the return waits for the rest.';
    case 'cards_cost_money': return 'Turning points into a gift card lets the same money earn twice.';
    case 'thanks_settle': return 'A thank-you for spending should go back when the spending does, out of the refund if it is already spent.';
    case 'thanks_wait': return 'A thank-you that can be spent at once can be gone before the return arrives.';
    case 'gift_cards_no_thanks': return 'Buying store money is not spending it.';
    case 'one_card_one_shopper': return 'Two accounts with one bank card are one person.';
  }
}
