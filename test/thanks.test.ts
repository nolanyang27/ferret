import { describe, expect, it } from 'vitest';
import { play } from '../src/core/engine.ts';
import { formatStore, parseStore } from '../src/core/language.ts';
import { judge } from '../src/core/promises.ts';
import { samples } from '../src/core/samples.ts';
import type { Guard, Intent, Store } from '../src/core/types.ts';
import { back, big, buy, store, ten } from './fixtures.ts';

const reward = { name: 'Regulars', every: 10000, card: 1000, takenBackOnReturn: false };
const referral = { min: 5000, card: 1500, takenBackOnReturn: false };
const wants: Intent = { words: '', promises: [{ type: 'earned_after_return', except: [] }, { type: 'no_free_money' }] };
const once: Intent = { words: '', promises: [{ type: 'one_each' }] };
const with_ = (s: Store, ...guards: Guard[]): Store => ({ ...s, guards });

describe('rewards', () => {
  const s = store({ reward });
  it('pays a card for every $100 spent, across orders', () => {
    expect(play(s, [buy({ flask: 2 })]).gift).toBe(0);
    expect(play(s, [buy({ flask: 2 }), buy({ flask: 2 })]).gift).toBe(1000);
    expect(play(s, [buy({ boots: 2 })]).gift).toBe(2000);
  });
  it('does not pay twice for spending that came back and was spent again', () => {
    expect(play(s, [buy({ boots: 1 }), back({ boots: 1 }), buy({ boots: 1 })]).gift).toBe(1000);
  });
  it('is a leak when the goods go back and the card stays', () => {
    expect(judge(s, wants, [buy({ boots: 1 }), back({ boots: 1 })])).toMatchObject({ promise: 'earned_after_return', amount: 1000 });
  });
  it('taking the card back is not enough once it has been spent', () => {
    const taken = store({ reward: { ...reward, takenBackOnReturn: true } });
    const quick = [buy({ boots: 1 }), back({ boots: 1 })];
    const spent = [buy({ boots: 1 }), buy({ socks: 1 }, { useGiftCard: true }), back({ boots: 1 })];
    expect(judge(taken, wants, quick)).toBeNull();
    expect(judge(taken, wants, spent)).toMatchObject({ amount: 1000 });
    expect(judge(with_(taken, { type: 'thanks_settle' }), wants, spent)).toBeNull();
    expect(judge(with_(s, { type: 'thanks_settle' }), wants, spent)).toBeNull();
  });
  it('a card that has to wait still arrives in the end, and only if it is still earned', () => {
    const waits = with_(store({ reward: { ...reward, takenBackOnReturn: true } }), { type: 'thanks_wait' });
    expect(play(waits, [buy({ boots: 1 })]).gift).toBe(1000);
    expect(play(waits, [buy({ boots: 1 }), buy({ socks: 1 }, { useGiftCard: true })]).cash).toBe(13800);
    expect(play(waits, [buy({ boots: 1 }), back({ boots: 1 })]).gift).toBe(0);
  });
  it('gift cards can be kept out of the count', () => {
    expect(play(s, [buy({ card50: 2 })]).gift).toBe(11000);
    expect(play(with_(s, { type: 'gift_cards_no_thanks' }), [buy({ card50: 2 })]).gift).toBe(10000);
  });
});

describe('inviting a second account', () => {
  const s = store({ referral });
  const self = [buy({ boots: 1 }, { as: 1, invitedBy: 0 })];
  it('pays the host once, for a first order that is big enough', () => {
    expect(play(s, self).gift).toBe(1500);
    expect(play(s, [buy({ flask: 1 }, { as: 1, invitedBy: 0 })]).gift).toBe(0);
    expect(play(s, [...self, ...self]).gift).toBe(1500);
    expect(play(s, [buy({ boots: 1 }, { invitedBy: 0 })]).gift).toBe(0);
  });
  it('is one person taking two welcomes', () => {
    expect(judge(s, once, self)).toMatchObject({ promise: 'one_each', amount: 1500 });
    expect(judge(with_(s, { type: 'one_card_one_shopper' }), once, self)).toBeNull();
  });
  it('leaves a real friend alone', () => {
    const friend = [buy({ boots: 1 }, { as: 1, invitedBy: 0, friend: true })];
    expect(judge(s, once, friend)).toBeNull();
    expect(play(with_(s, { type: 'one_card_one_shopper' }), friend).gift).toBe(1500);
  });
  it('is a leak when the friend sends it all back', () => {
    expect(judge(s, wants, [...self, back({ boots: 1 })])).toMatchObject({ promise: 'earned_after_return', amount: 1500 });
  });
});

describe('accounts', () => {
  it('each get a once-per-shopper code, until one card means one shopper', () => {
    const s = store({ rules: [{ ...ten, oncePerShopper: true }] });
    const twice = [buy({ boots: 1 }, { codes: ['TEN'] }), buy({ boots: 1 }, { codes: ['TEN'], as: 1 })];
    expect(play(s, twice).cash).toBe(21600);
    expect(judge(s, once, twice)).toMatchObject({ amount: 1200 });
    expect(play(with_(s, { type: 'one_card_one_shopper' }), twice).cash).toBe(22800);
  });
  it('do not share points', () => {
    const s = store({ points: { perDollar: 10, centsPerPoint: 1, takenBackOnReturn: true } });
    expect(play(s, [buy({ boots: 1 }), buy({ socks: 1 }, { as: 1, usePoints: true })]).cash).toBe(13800);
    expect(play(s, [buy({ boots: 1 }), buy({ socks: 1 }, { usePoints: true })]).cash).toBe(12600);
  });
});

it('rewards, referrals and their guards read back the way they were written', () => {
  const s = store({ id: 'test', reward, referral, rules: [big], guards: [{ type: 'thanks_settle' }, { type: 'thanks_wait' }, { type: 'gift_cards_no_thanks' }, { type: 'one_card_one_shopper' }] });
  const read = parseStore(formatStore(s));
  expect(read.problems).toEqual([]);
  expect(read.store).toMatchObject({ reward, referral, guards: s.guards });
  expect(parseStore('reward: something').problems[0]!.message).toContain('Write a reward like this');
});

it('a return too small to cover a spent reward card has to wait', () => {
  // Found by the trained network. The mug's refund is $1, because sending it back also breaks a deal, and $14 of the card was forgotten.
  const owl = samples.find((x) => x.id === 'nightowl')!.store;
  const s = with_(owl, ...owl.guards, { type: 'cards_cost_money' }, { type: 'points_settle' }, { type: 'thanks_settle' }, { type: 'gift_cards_no_thanks' });
  const plan = [
    buy({ 'burr-grinder': 6 }, { codes: ['FIRSTCUP'] }), buy({ 'burr-grinder': 1 }),
    buy({ 'burr-grinder': 1, 'night-owl-mug': 1 }, { useGiftCard: true }), buy({ 'sampler-box': 1 }), back({ 'burr-grinder': 3 }),
  ];
  expect(play(s, plan).refused).toBeNull();
  expect(play(s, [...plan, back({ 'night-owl-mug': 1 }, 2)]).refused).toMatch(/already spent/);
  // Sent back together with enough else, it goes through.
  expect(play(s, [...plan, back({ 'night-owl-mug': 1, 'burr-grinder': 1 }, 2)]).refused).toBeNull();
});
