/** The demo shop, set up with Vendure's own built-in promotions. */
import type { Product } from '../src/core/types.ts';

const op = (code: string, args: object = {}) => ({ code, arguments: Object.entries(args).map(([name, value]) => ({ name, value: JSON.stringify(value) })) });
const promotion = (name: string, conditions: object[], actions: object[], more: object = {}) => ({ enabled: true, conditions, actions, translations: [{ languageCode: 'en', name }], ...more });
type Ids = (sku: string) => string;

export const products: Product[] = [
  { id: 'boots', name: 'Trail Boots', price: 12000, category: 'shoes' },
  { id: 'runners', name: 'Trail Runners', price: 8900, category: 'shoes' },
  { id: 'socks', name: 'Wool Socks', price: 1800, category: 'basics' },
  { id: 'liner', name: 'Sock Liners', price: 900, category: 'basics' },
  { id: 'jacket', name: 'Rain Jacket', price: 9500, category: 'clothing' },
  { id: 'fleece', name: 'Fleece Pullover', price: 6400, category: 'clothing' },
  { id: 'cap', name: 'Field Cap', price: 2800, category: 'clothing' },
  { id: 'mug', name: 'Camp Mug', price: 1600, category: 'gear' },
  { id: 'stove', name: 'Pocket Stove', price: 5400, category: 'gear' },
  { id: 'lantern', name: 'Tent Lantern', price: 3900, category: 'gear' },
  { id: 'pack', name: 'Day Pack', price: 7600, category: 'bags' },
  { id: 'pouch', name: 'Dry Pouch', price: 2200, category: 'bags' },
];

const over = (amount: number) => op('minimum_order_amount', { amount, taxInclusive: true });
export const promotions = [
  (id: Ids) => promotion('Boots bring socks', [op('buy_x_get_y_free', { amountX: 1, variantIdsX: [id('boots')], amountY: 1, variantIdsY: [id('socks')] })], [op('buy_x_get_y_free')]),
  (id: Ids) => promotion('Cap week', [over(5000)], [op('products_percentage_discount', { discount: 30, productVariantIds: [id('cap')] })]),
  () => promotion('Big basket', [over(10000)], [op('order_fixed_discount', { discount: 2000 })]),
  () => promotion('SAVE25', [over(15000)], [op('order_fixed_discount', { discount: 2500 })], { couponCode: 'SAVE25', perCustomerUsageLimit: 1 }),
  () => promotion('WELCOME15', [over(4000)], [op('order_percentage_discount', { discount: 15 })], { couponCode: 'WELCOME15', perCustomerUsageLimit: 1 }),
];
