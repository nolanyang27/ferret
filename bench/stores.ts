/**
 * Made-up stores for the test, drawn from a seed. Nothing in here knows how Ferret searches or fixes.
 * Prices, deals and limits are ordinary ones. About one store in four gets only deals with nothing to abuse.
 */
import { parseStore } from '../src/core/language.ts';
import { random } from '../src/core/search.ts';
import type { Intent, Store } from '../src/core/types.ts';

export const SHELVES: Record<string, [string, number, string][]> = {
  Coffee: [['Espresso Beans', 18, 'beans'], ['House Blend', 14, 'beans'], ['Pour Over Kit', 42, 'brewing'], ['Burr Grinder', 129, 'brewing'], ['Paper Filters', 7, 'brewing'], ['Travel Cup', 24, 'cups'], ['Latte Bowl', 16, 'cups'], ['Kettle', 89, 'brewing']],
  Books: [['Atlas', 48, 'reference'], ['Field Guide', 22, 'reference'], ['Poems', 15, 'fiction'], ['Novel', 19, 'fiction'], ['Box Set', 95, 'fiction'], ['Reading Lamp', 58, 'gifts'], ['Bookmark', 4, 'gifts'], ['Tote', 20, 'gifts']],
  Garden: [['Trowel', 12, 'tools'], ['Pruning Shears', 34, 'tools'], ['Hose', 55, 'tools'], ['Raised Bed', 140, 'planters'], ['Clay Pot', 9, 'planters'], ['Seed Mix', 6, 'seeds'], ['Tomato Starts', 11, 'seeds'], ['Gloves', 17, 'tools']],
  Beauty: [['Face Oil', 38, 'skin'], ['Cleanser', 24, 'skin'], ['Sunscreen', 19, 'skin'], ['Hair Mask', 28, 'hair'], ['Comb', 8, 'hair'], ['Perfume', 110, 'scent'], ['Candle', 32, 'scent'], ['Gift Set', 75, 'scent']],
  Pets: [['Dog Bed', 85, 'beds'], ['Cat Tree', 120, 'beds'], ['Chew Toy', 9, 'toys'], ['Feather Wand', 7, 'toys'], ['Dry Food', 46, 'food'], ['Treats', 11, 'food'], ['Leash', 23, 'walks'], ['Harness', 37, 'walks']],
  Sport: [['Yoga Mat', 45, 'mats'], ['Foam Roller', 29, 'mats'], ['Kettlebell', 64, 'weights'], ['Bands', 18, 'weights'], ['Running Vest', 98, 'clothing'], ['Socks', 12, 'clothing'], ['Bottle', 21, 'gear'], ['Headlamp', 39, 'gear']],
  Kitchen: [['Chef Knife', 105, 'knives'], ['Paring Knife', 26, 'knives'], ['Skillet', 78, 'pans'], ['Saucepan', 62, 'pans'], ['Apron', 30, 'linen'], ['Tea Towel', 9, 'linen'], ['Cutting Board', 44, 'boards'], ['Salt Cellar', 17, 'boards']],
  Toys: [['Train Set', 88, 'sets'], ['Blocks', 36, 'sets'], ['Puzzle', 18, 'games'], ['Card Game', 13, 'games'], ['Board Game', 49, 'games'], ['Plush Bear', 25, 'plush'], ['Plush Fox', 25, 'plush'], ['Stickers', 5, 'crafts']],
};

export interface TestStore { id: string; store: Store; intent: Intent }

export function makeStore(seed: number): TestStore {
  const rnd = random(seed * 7919 + 13);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
  const chance = (p: number) => rnd() < p;
  const kind = pick(Object.keys(SHELVES));
  const shelf = [...SHELVES[kind]!].sort(() => rnd() - 0.5).slice(0, 5 + Math.floor(rnd() * 4));
  const plain = chance(0.25);
  const lines = [`store "${kind} ${seed}"`, ...shelf.map(([n, p, c]) => `product "${n}" $${p} ${c}`)];
  const category = () => pick(shelf)[2];
  const item = () => pick(shelf)[0];
  const cheap = () => [...shelf].sort((a, b) => a[1] - b[1])[Math.floor(rnd() * 3)]![0];

  const limit = pick([30, 40, 50, 60]);
  if (plain) {
    // Percentages only, and never enough of them to pass the owner's limit.
    lines.push(`sale "Season sale": ${pick([5, 10, 15])}% off any ${category()}`);
    if (chance(0.5)) lines.push(`sale "Pick of the week": ${pick([5, 10])}% off ${item()}`);
    if (chance(0.6)) lines.push('code HELLO5: 5% off everything, once per shopper');
    if (chance(0.5)) lines.push(`shipping: $${pick([5, 6, 8])}`);
  } else {
    if (chance(0.35)) lines.push(`product "$${pick([25, 50])} Gift Card" $${pick([25, 50])} gift card`.replace(/\$(\d+) Gift Card" \$\d+/, (_, n) => `$${n} Gift Card" $${n}`));
    if (chance(0.5)) lines.push(`shipping: $${pick([5, 7, 9])}`);
    if (chance(0.3)) lines.push(`points: earn ${pick([1, 5, 10])} per $1, worth ${pick([1, 2])} cents each, ${pick(['taken back', 'kept'])} on return`);
    const deals = [
      () => `sale "Bundle": buy ${pick([1, 2])} ${item()}, get 1 ${cheap()} free`,
      () => `sale "Two for the shelf": buy 2 ${item()}, get ${pick([15, 20, 25])}% off any ${category()}`,
      () => { const min = pick([50, 75, 100, 150]); return `sale "Spend and save": spend $${min}, get $${Math.round(min * pick([0.1, 0.15, 0.2]))} off`; },
      () => `sale "Category week": spend $${pick([40, 60, 80])} on any ${category()}, get ${pick([10, 15, 20])}% off any ${category()}`,
      () => `sale "Free delivery": spend $${pick([40, 60, 75])}, get free shipping`,
      () => `sale "Markdown": ${pick([10, 20, 30])}% off any ${category()}`,
      () => `code WELCOME: ${pick([10, 15, 20])}% off everything, once per shopper`,
      () => { const min = pick([80, 100, 120]); return `code BIG: spend $${min}, get $${pick([15, 20, 25])} off`; },
      () => `code GIFT: spend $${pick([50, 70])}, get 1 ${cheap()} free`,
    ].sort(() => rnd() - 0.5);
    for (const d of deals.slice(0, 2 + Math.floor(rnd() * 3))) lines.push(d());
  }
  const { store, problems } = parseStore(lines.join('\n'));
  if (problems.length) throw new Error(`Store ${seed}, line ${problems[0]!.line}: ${problems[0]!.message}`);
  return {
    id: `${kind.toLowerCase()}-${seed}`, store,
    intent: { words: '', promises: [{ type: 'earned_after_return', except: [] }, { type: 'no_free_money' }, { type: 'max_off', percent: limit }] },
  };
}
