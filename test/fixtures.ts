import type { Intent, Product, Rule, Store } from '../src/core/types.ts';

export const boots: Product = { id: 'boots', name: 'Trail Boots', price: 12000, category: 'shoes' };
export const socks: Product = { id: 'socks', name: 'Wool Socks', price: 1800, category: 'basics' };
export const flask: Product = { id: 'flask', name: 'Steel Flask', price: 3000, category: 'gear' };
export const card50: Product = { id: 'card50', name: '$50 Gift Card', price: 5000, category: 'gift cards', giftCard: true };

export const bootsSocks: Rule = {
  id: 'bs', name: 'Boots bring socks',
  when: [{ type: 'buy', item: { type: 'product', id: 'boots' }, qty: 1 }],
  then: { type: 'free', item: { type: 'product', id: 'socks' }, qty: 1 },
};
export const big: Rule = {
  id: 'big', name: 'Big basket',
  when: [{ type: 'spend', min: 10000, on: { type: 'any' } }],
  then: { type: 'amount', off: 2000 },
};
export const ten: Rule = {
  id: 'ten', name: 'TEN', code: 'TEN', when: [], then: { type: 'percent', off: 10, on: { type: 'any' } },
};

export const store = (over: Partial<Store> = {}): Store => ({
  id: 't', name: 'Test', products: [boots, socks, flask, card50], rules: [], shipping: 0, guards: [], ...over,
});

export const wants: Intent = {
  words: '',
  promises: [{ type: 'earned_after_return', except: [] }, { type: 'no_free_money' }, { type: 'max_off', percent: 60 }],
};

export const buy = (items: Record<string, number>, over: object = {}) =>
  ({ do: 'buy' as const, items, codes: [] as string[], usePoints: false, useGiftCard: false, ...over });
export const back = (items: Record<string, number>, order = 0) => ({ do: 'return' as const, order, items });
