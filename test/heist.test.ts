import { describe, expect, test } from 'vitest';
import { makeDeepStore } from '../bench/deep.ts';
import { smallestSet, type Question } from '../src/agents/smallest.ts';
import { normalPlans, compareNormal } from '../src/agents/cashier.ts';
import { play } from '../src/core/engine.ts';
import { hasLongGame, heist, plainLook, playOut } from '../src/core/heist.ts';
import { smell, sight, trainedLook, weightCount } from '../src/core/nose.ts';
import { nose } from '../src/core/trained.ts';
import { judge } from '../src/core/promises.ts';
import { samples } from '../src/core/samples.ts';
import { random } from '../src/core/search.ts';
import type { Guard } from '../src/core/types.ts';
import { store } from './fixtures.ts';

const owl = samples.find((s) => s.id === 'nightowl')!;
const wallet = 50_000;
const game = (by: 'network' | 'plain', s = owl, tries = 6000) =>
  playOut(heist(s.store, s.intent, { tries, wallet, look: by === 'plain' ? plainLook(s.store) : trainedLook(nose, s.store, s.intent, wallet) }, random(1)));

describe('the long game', () => {
  test('stays inside the wallet, the steps and the tries, and its theft is real', () => {
    const { best, tried } = game('network');
    expect(tried).toBeLessThanOrEqual(6000);
    expect(best!.plan.length).toBeLessThanOrEqual(8);
    const o = play(owl.store, best!.plan, true);
    expect(o.refused).toBeNull();
    expect(Math.max(...o.receipt.map((r) => r.cashTotal))).toBeLessThanOrEqual(wallet);
    expect(judge(owl.store, owl.intent, best!.plan)!.amount).toBe(best!.loss);
    expect(best!.loss).toBeGreaterThan(10_000);
  });
  test('comes out the same every time', () => {
    expect(game('network', owl, 2000).best!.plan).toEqual(game('network', owl, 2000).best!.plan);
  });
  test('is only played where something carries over from one order to the next', () => {
    expect(hasLongGame(owl.store)).toBe(true);
    expect(hasLongGame(store({ products: [{ id: 'a', name: 'A', price: 100, category: 'x' }] }))).toBe(false);
  });
});

describe('the network', () => {
  test('reads any number of orders and gives a finite answer', () => {
    const look = smell(nose);
    for (const seed of [1, 2, 3]) {
      const { store: s, intent } = makeDeepStore(seed);
      for (const n of [0, 1, 8]) {
        const plan = Array.from({ length: n }, () => ({ do: 'buy' as const, items: { [s.products[0]!.id]: 1 }, codes: [], usePoints: false, useGiftCard: false }));
        expect(Number.isFinite(look(sight(s, intent, { plan, outcome: play(s, plan), loss: 0 }, wallet, 8 - n)))).toBe(true);
      }
    }
    expect(weightCount(nose)).toBe(50_209);
  });
  test('takes more than the hand-written look over a handful of practice stores', () => {
    const sum = (by: 'network' | 'plain') => [3, 4, 7, 9, 11].reduce((n, seed) => n + (game(by, { ...owl, ...makeDeepStore(seed) }, 5000).best?.loss ?? 0), 0);
    expect(sum('network')).toBeGreaterThan(sum('plain') * 1.3);
  }, 60_000);
});

describe('the smallest set', () => {
  const all: Guard[] = [
    { type: 'points_settle' }, { type: 'thanks_settle' }, { type: 'gift_cards_no_thanks' }, { type: 'gift_cards_no_points' }, { type: 'cards_cost_money' }, { type: 'one_card_one_shopper' }, { type: 'gift_cards_final' },
  ];
  const q = (): Question => {
    const { best } = game('network');
    const second = game('plain').best!;
    return { store: owl.store, intent: owl.intent, tricks: [{ plan: best!.plan }, { plan: second.plan }], normal: normalPlans(owl.store, owl.intent, 1).plans, choices: all };
  };
  const solve = (x: Question) => { const it = smallestSet(x); for (;;) { const n = it.next(); if (n.done) return n.value; } };

  test('is as small as going through every set by hand says', () => {
    const x = q();
    const answer = solve(x);
    const works = (guards: Guard[]) => {
      const after = { ...x.store, guards: [...x.store.guards, ...guards] };
      return x.tricks.every((t) => !judge(after, x.intent, t.plan)) && compareNormal(x.store, after, x.normal).more === 0;
    };
    let fewest = Infinity;
    for (let mask = 0; mask < 1 << all.length; mask++) {
      const set = all.filter((_, i) => mask & (1 << i));
      if (set.length < fewest && works(set)) fewest = set.length;
    }
    expect(answer.complete).toBe(true);
    expect(answer.guards).toHaveLength(fewest);
    expect(works(answer.guards!)).toBe(true);
  }, 60_000);
  test('when there are too many sets to go through, still gives one that works and says it may not be the smallest', () => {
    const x = q();
    const { guards, complete } = solve({ ...x, most: 0 });
    expect(complete).toBe(false);
    const after = { ...x.store, guards: [...x.store.guards, ...guards!] };
    expect(x.tricks.every((t) => !judge(after, x.intent, t.plan))).toBe(true);
    expect(compareNormal(x.store, after, x.normal).more).toBe(0);
  });
  test('says so when nothing on offer works', () => {
    expect(solve({ ...q(), choices: [{ type: 'gift_cards_no_points' }] }).guards).toBeNull();
  });
});
