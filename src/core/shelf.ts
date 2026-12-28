/** Looks products up without walking the whole catalog, so a long one doesn't slow the hunt down. */
import type { Basket, Product, Store } from './types.ts';

interface Shelf { at: Map<string, number>; cards: Product[] }
/** Repaired copies of a store share its product list, so one index serves them all. */
const shelves = new WeakMap<Product[], Shelf>();

function shelf({ products }: Store): Shelf {
  let s = shelves.get(products);
  if (!s) {
    s = { at: new Map(products.map((p, i) => [p.id, i])), cards: products.filter((p) => p.giftCard) };
    shelves.set(products, s);
  }
  return s;
}

/** What is in a basket, in catalog order. */
export function inBasket(store: Store, items: Basket): Product[] {
  const { at } = shelf(store);
  const found: number[] = [];
  for (const id in items) if (items[id]! > 0) { const i = at.get(id); if (i !== undefined) found.push(i); }
  return found.sort((a, b) => a - b).map((i) => store.products[i]!);
}

export const giftCards = (store: Store): Product[] => shelf(store).cards;

/** "1 Burr Grinder", "2 Burr Grinders", "3 Trail Boots". */
export function counted(n: number, name: string): string {
  if (n === 1 || !/[a-z]$/i.test(name) || /s$/i.test(name)) return `${n} ${name}`;
  if (/(x|z|ch|sh)$/i.test(name)) return `${n} ${name}es`;
  return `${n} ${/[^aeiou]y$/i.test(name) ? `${name.slice(0, -1)}ies` : `${name}s`}`;
}
