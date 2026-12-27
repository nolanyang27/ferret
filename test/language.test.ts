import { describe, expect, test } from 'vitest';
import { formatGuard, formatRule, formatStore, parseRules, parseStore } from '../src/core/language.ts';
import { big, bootsSocks, store, ten } from './fixtures.ts';

const s = store({ rules: [bootsSocks, big] });
const one = (text: string) => {
  const r = parseRules(text, s);
  expect(r.problems).toEqual([]);
  return r.rules[0]!;
};
const problem = (text: string) => parseRules(text, s).problems[0]?.message ?? 'no problem';

describe('reading rules', () => {
  test('buy one thing, get another free', () => {
    expect(one('sale "Boots bring socks": buy 1 Trail Boots, get 1 Wool Socks free')).toMatchObject({ name: 'Boots bring socks 2', when: bootsSocks.when, then: bootsSocks.then });
  });
  test('spend an amount, get money off', () => {
    expect(one('sale "Big basket": spend $100, get $20 off')).toMatchObject({ when: big.when, then: big.then });
  });
  test('a code with a percentage and a limit', () => {
    expect(one('code TEN: 10% off everything, once per shopper')).toMatchObject({ code: 'TEN', when: [], then: ten.then, oncePerShopper: true });
  });
  test('categories, spend on a category, free shipping, cents', () => {
    expect(one('sale "Shoe week": 15% off any shoes').then).toEqual({ type: 'percent', off: 15, on: { type: 'category', id: 'shoes' } });
    expect(one('code KIT: spend $49.50 on any gear, get free shipping')).toMatchObject({ when: [{ type: 'spend', min: 4950, on: { type: 'category', id: 'gear' } }], then: { type: 'free_shipping' } });
  });
  test('is relaxed about case, plurals and spaces', () => {
    expect(one('SALE "x" :  Buy 2 wool sock ,  get 1 STEEL FLASKS free').when).toEqual([{ type: 'buy', item: { type: 'product', id: 'socks' }, qty: 2 }]);
  });
  test('a second sale with the same name gets a number, and a second copy of a code is refused', () => {
    expect(one('sale "Big basket": 5% off everything')).toMatchObject({ id: 'big-basket-2', name: 'Big basket 2' });
    const withCode = store({ rules: [{ ...ten, id: 'ten', name: 'TEN', code: 'TEN' }] });
    expect(parseRules('code TEN: 5% off everything', withCode).problems[0]?.message).toBe('There is already a code TEN.');
  });
  test('skips blank lines and comments, and keeps line numbers', () => {
    const r = parseRules('\n# hello\nsale "a": 5% off everything\nnonsense', s);
    expect(r.rules).toHaveLength(1);
    expect(r.problems[0]!.line).toBe(4);
  });
  test('ids never clash with rules already in the store', () => {
    const r = parseRules('sale "a": 5% off everything\nsale "a": 6% off everything', s);
    expect(new Set(r.rules.map((x) => x.id)).size).toBe(2);
  });
  test('says plainly what is wrong', () => {
    expect(problem('sale "a": buy 1 Rocket, get $5 off')).toMatch(/doesn't sell "Rocket"/);
    expect(problem('sale "a": 150% off everything')).toMatch(/between 1 and 100/);
    expect(problem('sale "a": spend $0, get $5 off')).toMatch(/more than \$0/);
    expect(problem('buy boots')).toMatch(/Start with/);
    expect(problem('sale "a":')).toMatch(/what the shopper gets/);
    expect(problem('sale "a": buy 100000 Trail Boots, get $5 off')).toMatch(/up to 100/);
  });
});

describe('reading a whole store', () => {
  test('says what a product line should look like, and what is too long', () => {
    const say = (t: string) => parseStore(t).problems[0]?.message;
    expect(say('product "Boots" shoes')).toMatch(/product "Trail Boots" \$120 shoes/);
    expect(say('product Boots $120 shoes')).toMatch(/product "Trail Boots" \$120 shoes/);
    expect(say(`sale "${'x'.repeat(61)}": 10% off everything`)).toMatch(/60 characters/);
    expect(say(`product "${'x'.repeat(61)}" $5 shoes`)).toMatch(/60 characters/);
    expect(say(`code ${'X'.repeat(25)}: 10% off everything`)).toMatch(/2 to 24 letters/);
    expect(say('store Trailhead')).toMatch(/store "Your store"/);
    expect(say('shipping $5')).toMatch(/shipping: \$5/);
    expect(say('points: 5')).toMatch(/points: earn 1 per \$1/);
    expect(say('hello')).toMatch(/Start with/);
  });
});

describe('writing rules', () => {
  test('every rule and guard survives a round trip', () => {
    const full = store({
      shipping: 600,
      points: { perDollar: 5, centsPerPoint: 1, takenBackOnReturn: false },
      rules: [bootsSocks, big, { ...ten, oncePerShopper: true }, { ...bootsSocks, id: 'one', name: 'One gift', oncePerOrder: true }, { id: 'fs', name: 'Free delivery', when: [{ type: 'spend', min: 5000, on: { type: 'category', id: 'shoes' } }], then: { type: 'free_shipping' } }],
      guards: [
        { type: 'recheck', rule: 'bs' }, { type: 'refund_must_cover', rule: 'bs' }, { type: 'skip_gift_cards', rule: 'ten' },
        { type: 'no_combine', rules: ['big', 'ten'] }, { type: 'cap', percent: 60 }, { type: 'gift_cards_final' },
        { type: 'gift_cards_no_points' }, { type: 'points_settle' },
      ],
    });
    const back = parseStore(formatStore(full));
    expect(back.problems).toEqual([]);
    expect(formatStore(back.store)).toBe(formatStore(full));
    expect(back.store.guards).toHaveLength(8);
  });
  test('reads like a sentence', () => {
    expect(formatRule(bootsSocks, s)).toBe('sale "Boots bring socks": buy 1 Trail Boots, get 1 Wool Socks free');
    expect(formatGuard({ type: 'recheck', rule: 'bs' }, s)).toBe('on return, take back "Boots bring socks" if it is no longer earned');
  });
});
