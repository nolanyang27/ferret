/**
 * Harder made-up stores. Each one already has the guards that stop every trick inside a single order, and then adds what grown-up
 * shops add: rewards for spending over time, cards for inviting friends, points. What is left to steal takes several orders.
 * Nothing in here knows how Ferret searches or fixes.
 */
import { parseStore } from '../src/core/language.ts';
import { random } from '../src/core/search.ts';
import type { Guard, Intent } from '../src/core/types.ts';
import { SHELVES, type TestStore } from './stores.ts';

export function makeDeepStore(seed: number): TestStore {
  const rnd = random(seed * 6151 + 29);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
  const chance = (p: number) => rnd() < p;
  const kind = pick(Object.keys(SHELVES));
  const shelf = [...SHELVES[kind]!].sort(() => rnd() - 0.5).slice(0, 5 + Math.floor(rnd() * 4));
  const category = () => pick(shelf)[2];
  const item = () => pick(shelf)[0];
  const cheap = () => [...shelf].sort((a, b) => a[1] - b[1])[Math.floor(rnd() * 3)]![0];
  const lines = [`store "${kind} ${seed}"`, ...shelf.map(([n, p, c]) => `product "${n}" $${p} ${c}`)];
  if (chance(0.4)) { const n = pick([25, 50]); lines.push(`product "$${n} Gift Card" $${n} gift card`); }
  if (chance(0.5)) lines.push(`shipping: $${pick([5, 7, 9])}`);

  const extras = [
    () => `points: earn ${pick([1, 5, 10])} per $1, worth ${pick([1, 2])} cents each, taken back on return`,
    () => { const every = pick([100, 150, 200, 250]); return `reward "Regulars": every $${every} spent, get a $${Math.round(every * pick([0.08, 0.1, 0.15]))} gift card, taken back on return`; },
    () => `referral: a new shopper spends $${pick([40, 60, 80, 100])}, whoever invited them gets a $${pick([10, 15, 20])} gift card, taken back on return`,
  ].sort(() => rnd() - 0.5);
  for (const e of extras.slice(0, 1 + Math.floor(rnd() * 3))) lines.push(e());

  const deals = [
    () => `sale "Bundle": buy ${pick([1, 2])} ${item()}, get 1 ${cheap()} free`,
    () => { const min = pick([50, 75, 100, 150]); return `sale "Spend and save": spend $${min}, get $${Math.round(min * pick([0.1, 0.15, 0.2]))} off`; },
    () => `sale "Category week": spend $${pick([40, 60, 80])} on any ${category()}, get ${pick([10, 15, 20])}% off any ${category()}`,
    () => `sale "Markdown": ${pick([10, 20])}% off any ${category()}`,
    () => `code WELCOME: ${pick([10, 15, 20])}% off everything, once per shopper`,
    () => { const min = pick([80, 100, 120]); return `code BIG: spend $${min}, get $${pick([15, 20])} off`; },
  ].sort(() => rnd() - 0.5);
  for (const d of deals.slice(0, 1 + Math.floor(rnd() * 3))) lines.push(d());

  const { store, problems } = parseStore(lines.join('\n'));
  if (problems.length) throw new Error(`Deep store ${seed}, line ${problems[0]!.line}: ${problems[0]!.message}`);
  const percent = pick([40, 50, 60]);
  const each = (type: 'recheck' | 'refund_must_cover' | 'skip_gift_cards'): Guard[] => store.rules.map((r) => ({ type, rule: r.id }));
  const cards = store.products.some((p) => p.giftCard);
  store.guards = [...each('recheck'), ...each('refund_must_cover'), ...(cards ? each('skip_gift_cards') : []), { type: 'cap', percent }];
  const intent: Intent = {
    words: '',
    promises: [{ type: 'earned_after_return', except: [] }, { type: 'no_free_money' }, { type: 'max_off', percent }, ...(chance(0.5) ? [{ type: 'one_each' as const }] : [])],
  };
  return { id: `deep-${kind.toLowerCase()}-${seed}`, store, intent };
}
