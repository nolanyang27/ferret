import { describe, expect, test } from 'vitest';
import { play } from '../src/core/engine.ts';
import { describeLeak } from '../src/core/leak.ts';
import { parseStore } from '../src/core/language.ts';
import { judge } from '../src/core/promises.ts';
import { baskets, hunt, secondGuess } from '../src/core/search.ts';
import { everySafeguard } from '../src/agents/fixer.ts';
import { makeStore } from '../bench/stores.ts';
import { samples } from '../src/core/samples.ts';
import type { Guard, Intent, Rule, Store } from '../src/core/types.ts';
import { back, big, boots, bootsSocks, buy, flask, socks, store, ten, wants } from './fixtures.ts';

const run = (s: Store, intent: Intent = wants, over = {}) => {
  const it = hunt(s, intent, { budget: 20000, seed: 1, ...over });
  for (;;) {
    const n = it.next();
    if (n.done) return n.value;
  }
};

test('buying extra and sending it back is shown as the plain order it amounts to', () => {
  const half: Rule = { ...ten, id: 'half', code: 'HALF', then: { type: 'percent', off: 80, on: { type: 'any' } } };
  const s = store({ rules: [half] });
  const only = { words: '', promises: [{ type: 'max_off' as const, percent: 50 }] };
  const plan = [buy({ socks: 4 }, { codes: ['HALF'] }), back({ socks: 2 })];
  expect(describeLeak(s, only, plan, judge(s, only, plan)!, 'search')).toMatchObject({ contradiction: true, headline: 'Keep 1 Wool Socks for $3.60 instead of $9.00' });
});
test('a clumsy version of a leak is shown in its simplest form, whatever promise that breaks', () => {
  const s = store({ rules: [bootsSocks, { ...ten, oncePerShopper: true }] });
  const plan = [buy({ boots: 1, socks: 1 }, { codes: ['TEN'] }), buy({ boots: 1 }, { codes: ['TEN'] }), back({ boots: 1 })];
  const l = describeLeak(s, wants, plan, judge(s, wants, plan)!, 'search');
  expect(l).toMatchObject({ headline: 'Keep 1 Wool Socks for $0.00', amount: 1800 });
});

describe('judging a plan against the promises', () => {
  test('keeping the free socks after returning the boots costs their price', () => {
    expect(judge(store({ rules: [bootsSocks] }), wants, [buy({ boots: 1, socks: 1 }), back({ boots: 1 })]))
      .toMatchObject({ promise: 'earned_after_return', amount: 1800, netPaid: 0, shouldPay: 1800 });
  });
  test('an honest order and an honest return are fine', () => {
    const s = store({ rules: [bootsSocks, big, ten] });
    expect(judge(s, wants, [buy({ boots: 1, socks: 1 }, { codes: ['TEN'] })])).toBeNull();
    expect(judge(s, wants, [buy({ boots: 1, flask: 1 }), back({ flask: 1 })])).toBeNull();
    expect(judge(s, wants, [buy({ boots: 1, socks: 1 }), back({ boots: 1, socks: 1 })])).toBeNull();
  });
  test('the limit covers what a shopper keeps, not only what they checked out with', () => {
    const half: Rule = { ...ten, id: 'half', code: 'HALF', then: { type: 'percent', off: 50, on: { type: 'product', id: 'socks' } } };
    const s = store({ rules: [half] });
    const only = { words: '', promises: [{ type: 'max_off' as const, percent: 30 }] };
    const order = buy({ boots: 1, socks: 1 }, { codes: ['HALF'] });
    expect(judge(s, only, [order])).toBeNull();
    // Keeping only the socks is the same as buying only the socks, which is past the limit.
    expect(judge(s, only, [buy({ socks: 1 }, { codes: ['HALF'] })])).toMatchObject({ amount: 360 });
    expect(judge(s, only, [order, back({ boots: 1 })])).toMatchObject({ promise: 'max_off', amount: 360, netPaid: 900, shouldPay: 1260 });
    expect(judge({ ...s, guards: [{ type: 'cap', percent: 30 }] }, only, [order, back({ boots: 1 })])).toBeNull();
  });
  test('a deal the owner lets shoppers keep after a return is not held against the limit', () => {
    const s = store({ rules: [bootsSocks] });
    const plan = [buy({ boots: 1, socks: 1 }), back({ boots: 1 })];
    const kind = (except: string[]) => ({ words: '', promises: [{ type: 'earned_after_return' as const, except }, { type: 'max_off' as const, percent: 30 }] });
    expect(judge(s, kind([]), plan)).toMatchObject({ amount: 1800 });
    expect(judge(s, kind([bootsSocks.id]), plan)).toBeNull();
  });
  test('each order is held to the limit on its own', () => {
    const deep: Rule = { ...ten, id: 'deep', code: 'DEEP', then: { type: 'percent', off: 70, on: { type: 'any' } } };
    expect(judge(store({ rules: [deep] }), wants, [buy({ socks: 1 }, { codes: ['DEEP'] }), buy({ boots: 1 })])?.promise).toBe('max_off');
  });
  test('an owner may let one deal go', () => {
    const relaxed: Intent = { words: '', promises: [{ type: 'earned_after_return', except: ['bs'] }] };
    expect(judge(store({ rules: [bootsSocks] }), relaxed, [buy({ boots: 1, socks: 1 }), back({ boots: 1 })])).toBeNull();
    expect(judge(store({ rules: [bootsSocks, big] }), relaxed, [buy({ boots: 1, flask: 1 }), back({ boots: 1 })])?.amount).toBeGreaterThan(0);
  });
  test('a discounted gift card is free money even when goods are in the basket', () => {
    expect(judge(store({ rules: [ten] }), wants, [buy({ card50: 1, flask: 1 }, { codes: ['TEN'] })]))
      .toMatchObject({ promise: 'no_free_money', amount: 500 });
  });
  test('a gift card that pushes the basket over a threshold is free money too', () => {
    const s = store({ rules: [big] });
    expect(judge(s, wants, [buy({ card50: 1, flask: 2 })])).toMatchObject({ promise: 'no_free_money', amount: 2000 });
    expect(judge(s, wants, [buy({ card50: 1, boots: 1 })])).toBeNull();
  });
  test('more than the allowed discount breaks max_off', () => {
    const deep: Rule = { ...ten, id: 'deep', code: 'DEEP', then: { type: 'percent', off: 70, on: { type: 'any' } } };
    expect(judge(store({ rules: [deep] }), wants, [buy({ boots: 1 }, { codes: ['DEEP'] })]))
      .toMatchObject({ promise: 'max_off', amount: 1200 });
  });
});

describe('hunting', () => {
  test('small baskets include one that earns a gift only because the gift itself counts', () => {
    // Practice store 43: spend $70 with the $18 gift inside, send the gift back, and free delivery was never earned.
    const { store: s } = makeStore(43);
    const total = (b: Record<string, number>) => s.products.reduce((n, p) => n + (b[p.id] ?? 0) * p.price, 0);
    expect(baskets(s).some((b) => b.bands === 1 && total(b) >= 7000 && total(b) - 1800 < 6000)).toBe(true);
  });
  test('small baskets include one so big that a percentage is worth more than the item that earns it', () => {
    const rule: Rule = { id: 'pair', name: 'Pair', when: [{ type: 'buy', item: { type: 'product', id: 'flask' }, qty: 1 }], then: { type: 'percent', off: 5, on: { type: 'category', id: 'shoes' } } };
    const s = store({ products: [boots, socks, flask], rules: [rule], guards: [{ type: 'recheck', rule: 'pair' }] });
    // 5% off six pairs of boots is $36, and the flask is $30.
    expect(baskets(s)).toContainEqual({ flask: 1, boots: 6 });
  });
  test('nor is holding them over several orders', () => {
    const s = store({ points: { perDollar: 5, centsPerPoint: 2, takenBackOnReturn: false }, guards: [{ type: 'points_settle' }] });
    const spend = { usePoints: true };
    expect(judge(s, wants, [buy({ boots: 2 }), buy({ flask: 1 }, spend), buy({ flask: 1 }, spend), buy({ boots: 1 }, spend), back({ flask: 1 }, 1)])).toBeNull();
  });
  test('a code used up on something sent back is not a leak when skipping that code was cheaper anyway', () => {
    const off15: Rule = { id: 'w', name: 'WELCOME', code: 'WELCOME', when: [], then: { type: 'percent', off: 15, on: { type: 'any' } }, oncePerShopper: true };
    const big25: Rule = { id: 'b', name: 'BIG', code: 'BIG', when: [{ type: 'spend', min: 12000, on: { type: 'any' } }], then: { type: 'amount', off: 2500 } };
    const s = store({ rules: [off15, big25] });
    // With WELCOME the basket falls under $120 and BIG is lost. Without it, BIG alone is the better price, honestly.
    expect(judge(s, wants, [buy({ socks: 1 }, { codes: ['WELCOME'] }), back({ socks: 1 }), buy({ boots: 1 }, { codes: ['WELCOME', 'BIG'] })])).toBeNull();
  });
  test('an honest shopper may save a welcome code for none of the orders, not only move it once', () => {
    // WELCOME on either order drops it under $120 and loses BIG, so leaving it off one order just moves it to the other.
    const s = store({
      products: [{ id: 'kettle', name: 'Kettle', price: 12900, category: 'x' }, { id: 'tray', name: 'Tray', price: 13800, category: 'x' }, { id: 'filter', name: 'Filter', price: 700, category: 'x' }],
      rules: [
        { id: 'w', name: 'WELCOME', code: 'WELCOME', oncePerShopper: true, when: [], then: { type: 'percent', off: 15, on: { type: 'any' } } },
        { id: 'big', name: 'BIG', code: 'BIG', when: [{ type: 'spend', min: 12000, on: { type: 'any' } }], then: { type: 'amount', off: 2500 } },
      ],
    });
    const both = { codes: ['WELCOME', 'BIG'] };
    const plan = [buy({ filter: 1 }, { codes: ['WELCOME'] }), back({ filter: 1 }), buy({ tray: 1 }, both), buy({ kettle: 1 }, both)];
    expect(judge(s, wants, plan)).toBeNull();
  });
  test('after a return, kept points and the lower price together are worth no more than buying just that', () => {
    const s = store({
      products: [{ id: 'towel', name: 'Tea Towel', price: 900, category: 'linen' }, { id: 'knife', name: 'Chef Knife', price: 10500, category: 'knives' }],
      points: { perDollar: 5, centsPerPoint: 2, takenBackOnReturn: false },
      rules: [
        { id: 'm', name: 'Markdown', when: [], then: { type: 'percent', off: 10, on: { type: 'category', id: 'knives' } } },
        { id: 'big', name: 'BIG', code: 'BIG', when: [{ type: 'spend', min: 10000, on: { type: 'any' } }], then: { type: 'amount', off: 1500 } },
      ],
      guards: [{ type: 'points_settle' }],
    });
    const whole = play(s, [buy({ knife: 11, towel: 1 }, { codes: ['BIG'] }), back({ knife: 10 })]);
    const just = play(s, [buy({ knife: 1, towel: 1 }, { codes: ['BIG'] })]);
    expect(whole.net).toBe(just.net);
  });
  test('sending back what was bought beside a gift card is not free money', () => {
    // Taking the card out of the second order leaves nothing at all. The third order still happens, and earns the reward it always would.
    const s = store({ reward: { name: 'R', every: 13000, card: 2000, takenBackOnReturn: true }, guards: [{ type: 'gift_cards_no_thanks' }, { type: 'thanks_settle' }] });
    expect(judge(s, wants, [buy({ boots: 1 }), buy({ boots: 1, card50: 1 }), back({ boots: 1 }, 1), buy({ socks: 1 })])).toBeNull();
  });
  test('holding points instead of spending them is not a leak', () => {
    const s = store({ points: { perDollar: 10, centsPerPoint: 1, takenBackOnReturn: true }, guards: [{ type: 'points_settle' }] });
    const spend = { usePoints: true };
    // The return moves the points to a later order, which then earns on more cash. Paying cash there would earn the same.
    const plan = [buy({ boots: 5 }), buy({ boots: 1 }, spend), buy({ boots: 1 }, spend), back({ boots: 1 }, 1)];
    expect(judge(s, wants, plan)).toBeNull();
  });
  test('finds the socks for nothing, in the shortest form', () => {
    const { leaks } = run(store({ rules: [bootsSocks] }));
    expect(leaks[0]).toMatchObject({ amount: 1800, headline: 'Keep 1 Wool Socks for $0.00', rules: ['bs'], contradiction: false });
    expect(leaks[0]!.plan).toEqual([buy({ boots: 1, socks: 1 }), back({ boots: 1 })]);
    expect(leaks[0]!.receipt.map((r) => r.cashTotal)).toEqual([12000, 0]);
  });
  test('finds nothing in stores with nothing to find', () => {
    const sitewide: Rule = { id: 'all', name: 'All', when: [], then: { type: 'percent', off: 15, on: { type: 'category', id: 'shoes' } } };
    expect(run(store()).leaks).toEqual([]);
    expect(run(store({ rules: [sitewide], shipping: 600 })).leaks).toEqual([]);
    expect(run(store({ rules: [bootsSocks], guards: [{ type: 'recheck', rule: 'bs' }] })).leaks).toEqual([]);
  });
  test('reaches a threshold that takes many items', () => {
    const bulk: Rule = { ...big, id: 'bulk', when: [{ type: 'spend', min: 50000, on: { type: 'product', id: 'flask' } }], then: { type: 'amount', off: 15000 } };
    expect(run(store({ rules: [bulk] })).leaks[0]?.rules).toEqual(['bulk']);
  });
  test('finds points spent before the goods go back, a plan of three steps', () => {
    const { leaks } = run(store({ points: { perDollar: 10, centsPerPoint: 1, takenBackOnReturn: true } , guards: [{ type: 'gift_cards_no_points' }] }));
    expect(leaks[0]?.plan.length).toBe(3);
    expect(leaks[0]?.receipt.at(-1)?.text).toMatch(/^Return/);
  });
  test('marks rules that break the promise with no trick at all', () => {
    const deep: Rule = { ...ten, id: 'deep', code: 'DEEP', then: { type: 'percent', off: 70, on: { type: 'product', id: 'boots' } } };
    expect(run(store({ rules: [deep] })).leaks.find((l) => l.promise === 'max_off')?.contradiction).toBe(true);
  });
  test('same seed, same answer, and it stays inside its budget', () => {
    const s = store({ rules: [bootsSocks, big, ten], shipping: 600 });
    expect(run(s)).toEqual(run(s));
    const r = run(s, wants, { budget: 700 });
    expect(r.tried).toBeLessThanOrEqual(700);
  });
  test('tries plans handed to it first', () => {
    const plan = [buy({ boots: 1, socks: 1 }), back({ boots: 1 })];
    expect(run(store({ rules: [bootsSocks] }), wants, { budget: 1, seeds: [plan] }).leaks[0]?.amount).toBe(1800);
  });
});

test('finds a welcome code used again from a second account, and only when the owner minds', () => {
  const s = store({ products: [boots, socks, flask], rules: [{ ...ten, oncePerShopper: true }] });
  const look = (intent: Intent) => { const it = hunt(s, intent, { budget: 3000, seed: 3 }); for (;;) { const n = it.next(); if (n.done) return n.value; } };
  const found = look({ words: '', promises: [{ type: 'one_each' }] }).leaks[0]!;
  expect(found.promise).toBe('one_each');
  expect(found.plan.some((x) => x.do === 'buy' && x.as === 1)).toBe(true);
  expect(look({ words: '', promises: [{ type: 'no_free_money' }] }).leaks).toEqual([]);
});

describe('second-guessing a set of rules', () => {
  const guess = (seed: number, picked: Guard[]) => {
    const { store: s, intent } = makeStore(seed);
    const now = { ...s, guards: picked };
    const it = secondGuess(now, { ...s, guards: everySafeguard(s, intent) }, { ...intent, promises: intent.promises.filter((p) => p.type !== 'max_off') }, { budget: 30_000, seed: 1 });
    for (;;) { const n = it.next(); if (n.done) return { ...n.value, now, intent }; }
  };
  test('finds the return that is too small to pay for what it breaks', () => {
    // Practice store 3. Buy just over $80, use two codes, send back one $17 item: the refund can't cover the $20 it breaks.
    const { store: s } = makeStore(3);
    const each = (type: 'recheck' | 'skip_gift_cards', skip = '') => s.rules.filter((r) => r.name !== skip).map((r) => ({ type, rule: r.id }));
    const { leaks, now, intent } = guess(3, [...each('recheck', 'WELCOME'), ...each('skip_gift_cards'), { type: 'gift_cards_no_points' }, { type: 'cards_cost_money' }, { type: 'points_settle' }]);
    expect(leaks.length).toBeGreaterThan(0);
    expect(judge(now, intent, leaks[0]!.plan)?.promise).toBe('earned_after_return');
  });
  test('finds a return that breaks two deals and is too small to pay for both', () => {
    // Two plates and three bowls get $25 off from two deals. One plate sent back breaks both, and its $20 is too little to pay for them.
    const { store: s } = parseStore('store "T"\nproduct "Plate" $20 table\nproduct "Bowl" $15 table\nproduct "Vase" $40 decor\nsale "Bundle": buy 2 Plate, get 1 Bowl free\nsale "Gift": spend $70, get 1 Bowl free');
    const mind: Intent = { words: '', promises: [{ type: 'earned_after_return', except: [] }] };
    const it = secondGuess({ ...s, guards: ['bundle', 'gift'].map((rule) => ({ type: 'recheck' as const, rule })) }, { ...s, guards: everySafeguard(s, mind) }, mind, { budget: 8000, seed: 1 });
    let n = it.next();
    while (!n.done) n = it.next();
    expect(n.value.leaks[0]).toMatchObject({ promise: 'earned_after_return', amount: 500 });
  });
  test('points turned into a gift card are worth what cash is, so that alone is no theft', () => {
    const { store: s, intent } = samples.find((x) => x.id === 'nightowl')!;
    const all = [...s.guards, ...everySafeguard(s, intent).filter((g) => !s.guards.some((x) => JSON.stringify(x) === JSON.stringify(g)))];
    const plan = [buy({ 'burr-grinder': 8 }), buy({ '50-gift-card': 1 }, { usePoints: true }), buy({ 'bean-crate': 1 }, { usePoints: true, useGiftCard: true })];
    expect(judge({ ...s, guards: all.filter((g) => g.type !== 'cards_cost_money') }, intent, plan, 1)).toBeNull();
  });
  test('has nothing to say when nothing was left out', () => {
    const { store: s, intent } = makeStore(3);
    expect(guess(3, everySafeguard(s, intent)).tried).toBe(0);
  });
});
