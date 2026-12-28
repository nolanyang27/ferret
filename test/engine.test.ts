import { describe, expect, test } from 'vitest';
import { play } from '../src/core/engine.ts';
import type { Guard, Rule, Store } from '../src/core/types.ts';
import { back, big, bootsSocks, buy, store, ten } from './fixtures.ts';
import { parseStore } from '../src/core/language.ts';
import { counted } from '../src/core/shelf.ts';

const cash = (s: ReturnType<typeof store>, plan: Parameters<typeof play>[1]) => play(s, plan).cash;

test.each([[1, 'Burr Grinder', '1 Burr Grinder'], [2, 'Burr Grinder', '2 Burr Grinders'], [3, 'Trail Boots', '3 Trail Boots'], [2, 'Sampler Box', '2 Sampler Boxes'], [2, 'Toy', '2 Toys'], [2, 'Berry', '2 Berries'], [2, 'Mat 50', '2 Mat 50']])('%i of "%s" reads "%s"', (n, name, text) => expect(counted(n, name)).toBe(text));

describe('checkout', () => {
  test('charges list price when no rule applies', () => {
    expect(cash(store(), [buy({ boots: 1, socks: 2 })])).toBe(15600);
  });
  test('gives the free item only when it is in the basket with its trigger', () => {
    const s = store({ rules: [bootsSocks] });
    expect(cash(s, [buy({ boots: 1, socks: 1 })])).toBe(12000);
    expect(cash(s, [buy({ socks: 1 })])).toBe(1800);
    expect(cash(s, [buy({ boots: 1, socks: 2 })])).toBe(13800);
  });
  test('buy one get one on the same product needs two of them', () => {
    const bogo = { ...bootsSocks, when: [{ type: 'buy' as const, item: { type: 'product' as const, id: 'socks' }, qty: 1 }] };
    const s = store({ rules: [bogo] });
    expect(cash(s, [buy({ socks: 1 })])).toBe(1800);
    expect(cash(s, [buy({ socks: 2 })])).toBe(1800);
    expect(cash(s, [buy({ socks: 3 })])).toBe(3600);
  });
  test('a once per order deal gives one gift however many triggers there are', () => {
    expect(cash(store({ rules: [{ ...bootsSocks, oncePerOrder: true }] }), [buy({ boots: 2, socks: 2 })])).toBe(25800);
    expect(cash(store({ rules: [bootsSocks] }), [buy({ boots: 2, socks: 2 })])).toBe(24000);
  });
  test('a spend rule looks at the price after earlier discounts', () => {
    const s = store({ rules: [{ ...ten, code: undefined }, { ...big, when: [{ type: 'spend', min: 12000, on: { type: 'any' } }] }] });
    expect(cash(s, [buy({ boots: 1 })])).toBe(10800);
  });
  test('a code does nothing until typed, and once means once', () => {
    const s = store({ rules: [{ ...ten, oncePerShopper: true }] });
    expect(cash(s, [buy({ boots: 1 })])).toBe(12000);
    expect(cash(s, [buy({ boots: 1 }, { codes: ['TEN'] }), buy({ boots: 1 }, { codes: ['TEN'] })])).toBe(22800);
  });
  test('shipping is charged for goods, not for gift cards alone, and can be free', () => {
    const free = { id: 'fs', name: 'Free delivery', when: [{ type: 'spend' as const, min: 5000, on: { type: 'any' as const } }], then: { type: 'free_shipping' as const } };
    const s = store({ shipping: 600, rules: [free] });
    expect(cash(s, [buy({ socks: 1 })])).toBe(2400);
    expect(cash(s, [buy({ boots: 1 })])).toBe(12000);
    expect(cash(store({ shipping: 600 }), [buy({ card50: 1 })])).toBe(5000);
  });
  test('gift card money and points pay for later orders', () => {
    const s = store({ points: { perDollar: 5, centsPerPoint: 1, takenBackOnReturn: true } });
    const r = play(s, [buy({ card50: 1 }), buy({ boots: 1 }, { useGiftCard: true, usePoints: true })]);
    expect(r.cash).toBe(5000 + 12000 - 5000 - 250);
    expect(r.gift).toBe(0);
  });
});

describe('returns', () => {
  test('refund what was paid for the item, after its share of the discount', () => {
    const s = store({ rules: [big] });
    // $20 off spread over $120 + $30: boots carry $16.
    expect(cash(s, [buy({ boots: 1, flask: 1 }), back({ boots: 1 })])).toBe(13000 - 10400);
  });
  test('returning the boots leaves the socks for nothing', () => {
    expect(cash(store({ rules: [bootsSocks] }), [buy({ boots: 1, socks: 1 }), back({ boots: 1 })])).toBe(0);
  });
  test('a full return gives everything back, shipping included', () => {
    expect(cash(store({ shipping: 600, rules: [big] }), [buy({ boots: 1, flask: 1 }), back({ boots: 1, flask: 1 })])).toBe(0);
  });
  test('delivery is refunded once only gift cards are left', () => {
    expect(cash(store({ shipping: 600 }), [buy({ flask: 1, card50: 1 }), back({ flask: 1 })])).toBe(5000);
  });
  test('two part returns refund the same as one', () => {
    const s = store({ rules: [big] });
    expect(cash(s, [buy({ boots: 1, flask: 3 }), back({ flask: 1 }), back({ flask: 2 })]))
      .toBe(cash(s, [buy({ boots: 1, flask: 3 }), back({ flask: 3 })]));
  });
  test('cannot return what was not bought, or a gift card already spent', () => {
    expect(play(store(), [buy({ boots: 1 }), back({ socks: 1 })]).refused).toBeTruthy();
    const r = play(store(), [buy({ card50: 1 }), buy({ boots: 1 }, { useGiftCard: true }), back({ card50: 1 })]);
    expect(r.refused).toMatch(/spent/);
  });
  test('a refund goes back the way it was paid', () => {
    const r = play(store(), [buy({ card50: 1 }), buy({ flask: 1 }, { useGiftCard: true }), back({ flask: 1 }, 1)]);
    expect(r.cash).toBe(5000);
    expect(r.gift).toBe(5000);
  });
});

describe('guards', () => {
  test('recheck takes the lost deal out of the refund, once', () => {
    const s = store({ rules: [bootsSocks], guards: [{ type: 'recheck', rule: 'bs' }] });
    expect(cash(s, [buy({ boots: 1, socks: 1 }), back({ boots: 1 })])).toBe(1800);
    expect(cash(s, [buy({ boots: 1, socks: 1 }), back({ boots: 1 }), back({ socks: 1 })])).toBe(0);
    expect(cash(s, [buy({ boots: 1, socks: 1 }), back({ socks: 1 })])).toBe(12000);
  });
  test('recheck cannot take back more than the refund', () => {
    const rev = { ...bootsSocks, when: [{ type: 'buy' as const, item: { type: 'product' as const, id: 'socks' }, qty: 1 }], then: { type: 'free' as const, item: { type: 'product' as const, id: 'boots' }, qty: 1 } };
    const s = store({ rules: [rev], guards: [{ type: 'recheck', rule: 'bs' }] });
    expect(cash(s, [buy({ boots: 1, socks: 1 }), back({ socks: 1 })])).toBe(1800);
  });
  test('recheck charges the delivery that is no longer free', () => {
    const free = { id: 'fs', name: 'Free delivery', when: [{ type: 'spend' as const, min: 10000, on: { type: 'any' as const } }], then: { type: 'free_shipping' as const } };
    const s = store({ shipping: 600, rules: [free], guards: [{ type: 'recheck', rule: 'fs' }] });
    expect(cash(s, [buy({ boots: 1, socks: 1 }), back({ boots: 1 })])).toBe(2400);
  });
  test('refund_must_cover refuses a return only when the refund is too small', () => {
    const s = store({ rules: [big], guards: [{ type: 'recheck', rule: 'big' }, { type: 'refund_must_cover', rule: 'big' }] });
    // $18 socks tip $90 of flasks over $100. Sending the socks back refunds less than the $16.67 the flasks saved.
    expect(play(s, [buy({ flask: 3, socks: 1 }), back({ socks: 1 })]).refused).toMatch(/Big basket/);
    expect(cash(s, [buy({ flask: 3, socks: 1 }), back({ flask: 3 })])).toBe(1800);
    expect(cash(s, [buy({ flask: 3, socks: 1 }), back({ flask: 3, socks: 1 })])).toBe(0);
  });
  test('skip_gift_cards stops the discount and the head start toward it', () => {
    const s = store({ rules: [big, ten] });
    const g = store({ rules: [big, ten], guards: [{ type: 'skip_gift_cards', rule: 'big' }, { type: 'skip_gift_cards', rule: 'ten' }] });
    expect(cash(s, [buy({ card50: 2 }, { codes: ['TEN'] })])).toBe(7200);
    expect(cash(g, [buy({ card50: 2 }, { codes: ['TEN'] })])).toBe(10000);
    expect(cash(g, [buy({ card50: 1, flask: 2 })])).toBe(11000);
  });
  test('no_combine lets the first rule win', () => {
    const s = store({ rules: [big, ten], guards: [{ type: 'no_combine', rules: ['ten', 'big'] }] });
    expect(cash(s, [buy({ boots: 1 }, { codes: ['TEN'] })])).toBe(10000);
    expect(cash(s, [buy({ flask: 1 }, { codes: ['TEN'] })])).toBe(2700);
  });
  test('cap holds the whole order to a share of list price', () => {
    const half = { ...ten, id: 'half', code: 'HALF', then: { type: 'percent' as const, off: 50, on: { type: 'any' as const } } };
    const s = store({ rules: [big, half], guards: [{ type: 'cap', percent: 40 }] });
    expect(cash(s, [buy({ boots: 1 }, { codes: ['HALF'] })])).toBe(7200);
    expect(cash(s, [buy({ boots: 1 })])).toBe(10000);
  });
  test('cap still holds after part of the order goes back', () => {
    const s = store({ rules: [{ ...bootsSocks, then: { ...bootsSocks.then } }, big], guards: [{ type: 'cap', percent: 20 }] });
    // Alone, the socks and flask are $48, so at least $38.40 has to stay with the store.
    expect(cash(s, [buy({ boots: 1, socks: 1, flask: 1 }), back({ boots: 1 })])).toBe(3840);
  });
  test('a refund that covers each broken deal but not both together is refused', () => {
    // Boots, a flask and socks: the flask reaches both "Big basket" and "Pair up". Each took $16 off the boots, and the flask refund covers one, not both.
    const pair: Rule = { id: 'pair', name: 'Pair up', when: [{ type: 'buy', item: { type: 'product', id: 'flask' }, qty: 1 }], then: { type: 'amount', off: 2000 } };
    const high: Rule = { ...big, when: [{ type: 'spend', min: 12500, on: { type: 'any' } }] };
    const guards: Guard[] = ['big', 'pair'].flatMap((rule) => [{ type: 'recheck' as const, rule }, { type: 'refund_must_cover' as const, rule }]);
    const s = store({ rules: [pair, high], guards });
    expect(play(s, [buy({ boots: 1, flask: 1 }), back({ flask: 1 })]).refused).toMatch(/can't cover it/);
    expect(play(s, [buy({ boots: 1, flask: 1 }), back({ boots: 1, flask: 1 })])).toMatchObject({ refused: null, cash: 0 });
  });
  test('gift card and points guards', () => {
    const points = { perDollar: 5, centsPerPoint: 1, takenBackOnReturn: true };
    expect(play(store({ guards: [{ type: 'gift_cards_final' }] }), [buy({ card50: 1 }), back({ card50: 1 })]).refused).toBeTruthy();
    expect(play(store({ points, guards: [{ type: 'gift_cards_no_points' }] }), [buy({ card50: 1, flask: 1 })]).points).toBe(150);
  });
  test('points already spent are lost to the store unless they settle', () => {
    const points = { perDollar: 10, centsPerPoint: 1, takenBackOnReturn: true };
    const plan = [buy({ boots: 1 }), buy({ flask: 1 }, { usePoints: true }), back({ boots: 1 }, 0)];
    expect(cash(store({ points }), plan)).toBe(3000 - 1200);
    const settled = play(store({ points, guards: [{ type: 'points_settle' }] }), plan);
    // The flask earned 180 of its own points, so 1,020 cents still come out of the refund.
    expect(settled.points).toBe(0);
    expect(settled.cash).toBe(3000 - 1200 + 1020);
  });
  test('when a refund is a few cents too small for the card already spent, the shopper pays the rest', () => {
    const referral = { min: 13800, card: 1850, takenBackOnReturn: true };
    const shop = store({ referral, guards: [{ type: 'thanks_settle' }] });
    // Inviting this order earned an $18.50 card, which is spent. Then the $18 socks come back.
    const plan = [buy({ boots: 1, socks: 1 }, { as: 1, invitedBy: 0 }), buy({ flask: 1 }, { useGiftCard: true }), back({ socks: 1 }, 0)];
    const o = play(shop, plan);
    expect(o.refused).toBeNull();
    expect(o.gift).toBe(0);
    // What was kept is the boots and the flask, at full price.
    expect(o.cash).toBe(play(shop, [buy({ boots: 1 }), buy({ flask: 1 })]).cash);
  });
  test('a code that took nothing off at checkout is not used up, so it takes nothing off a return either', () => {
    // Found by the review of the proof. Typed beside a better deal, HELLO did nothing, then made the return $11.43 cheaper, and still worked on the next order.
    const { store: shop } = parseStore('store "Corner"\nproduct "Lamp" $80 home\nproduct "Rug" $60 home\nsale "Big basket": spend $100, get $20 off\ncode HELLO: 20% off everything, once per shopper');
    const s: Store = { ...shop, guards: [...['big-basket', 'hello'].map((rule) => ({ type: 'recheck' as const, rule })), { type: 'no_combine', rules: ['big-basket', 'hello'] }] };
    const plan = (codes: string[]) => [buy({ lamp: 1, rug: 1 }, { codes }), back({ rug: 1 }), buy({ lamp: 1 }, { codes: ['HELLO'] })];
    expect(cash(s, plan(['HELLO']))).toBe(cash(s, plan([])));
    expect(cash(s, plan(['HELLO']))).toBe(8000 + 6400);
  });
});
