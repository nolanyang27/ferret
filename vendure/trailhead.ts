/** The demo shop, set up with Vendure's own built-in promotions. */
import type { Product } from '../src/core/types.ts';

const op = (code: string, args: object = {}) => ({ code, arguments: Object.entries(args).map(([name, value]) => ({ name, value: JSON.stringify(value) })) });
const promotion = (name: string, conditions: object[], actions: object[], more: object = {}) => ({ enabled: true, conditions, actions, translations: [{ languageCode: 'en', name }], ...more });
type Ids = (sku: string) => string;

export const products: Product[] = [
  { id: 'boots', name: 'Trail Boots', price: 12000, category: 'shoes' },
  { id: 'socks', name: 'Wool Socks', price: 1800, category: 'basics' },
  { id: 'jacket', name: 'Rain Jacket', price: 9500, category: 'clothing' },
  { id: 'mug', name: 'Camp Mug', price: 1600, category: 'gear' },
];

export const promotions = [
  (id: Ids) => promotion('Boots bring socks', [op('buy_x_get_y_free', { amountX: 1, variantIdsX: [id('boots')], amountY: 1, variantIdsY: [id('socks')] })], [op('buy_x_get_y_free')]),
  () => promotion('Big basket', [op('minimum_order_amount', { amount: 10000, taxInclusive: true })], [op('order_fixed_discount', { discount: 2000 })]),
  () => promotion('SAVE25', [op('minimum_order_amount', { amount: 15000, taxInclusive: true })], [op('order_fixed_discount', { discount: 2500 })], { couponCode: 'SAVE25', perCustomerUsageLimit: 1 }),
];
