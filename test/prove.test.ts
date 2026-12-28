import { describe, expect, test } from 'vitest';
import { makeStore } from '../bench/stores.ts';
import { check } from '../check/check.js';
import { everySafeguard } from '../src/agents/fixer.ts';
import { runFerret } from '../src/agents/run.ts';
import { play } from '../src/core/engine.ts';
import { formatStore, parseStore } from '../src/core/language.ts';
import { judge } from '../src/core/promises.ts';
import { boundFor, prove, proofFile, slice, within } from '../src/core/prove.ts';
import { samples } from '../src/core/samples.ts';
import { random } from '../src/core/search.ts';
import type { Bound, Guard, Intent, Plan, Promise_, Proven, Report, Store } from '../src/core/types.ts';
import { back, buy, store as corner } from './fixtures.ts';
import { slowProve } from './slow-prove.ts';

const end = <T,>(it: Generator<number, T>): T => { for (;;) { const n = it.next(); if (n.done) return n.value; } };
const proved = (store: Store, intent: Intent, bound?: Bound): Proven => end(prove(store, intent, bound));
const SMALL: Bound = { items: 3, pair: 20_000 };
const shop = (text: string): Store => { const { store, problems } = parseStore(`store "Corner"\nproduct "Lamp" $80 home\nproduct "Rug" $60 home\n${text}`); expect(problems).toEqual([]); return store; };
const all: Promise_[] = [{ type: 'earned_after_return', except: [] }, { type: 'no_free_money' }, { type: 'max_off', percent: 40 }, { type: 'one_each' }];
const intent: Intent = { words: '', promises: all };

describe('one order can stand for any number', () => {
  // On each of these, no single order loses anything and two orders do.
  const back = 'guard: reward cards go back when the spending behind them does';
  const card = 'guard: accounts that pay with the same card count as one shopper';
  test.each([
    ['a welcome code used from two accounts', 'code HELLO: 20% off everything, once per shopper\nguard: on return, take back "HELLO" if it is no longer earned', card],
    ['inviting yourself', `referral: a new shopper spends $60, whoever invited them gets a $15 gift card, taken back on return\n${back}`, card],
    ['a reward for spending that comes back', 'reward "Club": every $150 spent, get a $30 gift card, taken back on return', back],
    ['points spent before their order comes back', 'points: earn 10 per $1, worth 1 cents each, taken back on return', 'guard: points already spent come out of the refund'],
  ])('only with the right safeguard: %s', (_, rules, guard) => {
    const open = proved(shop(rules), intent, SMALL);
    expect(open.proven).toBe(false);
    expect(open.missing).toHaveLength(1);
    expect(open.holes).toEqual([]);
    const shut = proved(shop(`${rules}\n${guard}`), intent, SMALL);
    expect(shut.missing).toEqual([]);
    expect(shut.proven).toBe(true);
  });
});

describe('the holes it finds', () => {
  test('are real orders: the judge finds the same loss when they are played', () => {
    for (const seed of [2, 3, 7, 13]) {
      const { store, intent } = makeStore(seed);
      for (const h of proved(store, intent, SMALL).holes) {
        expect(play(store, h.plan).refused).toBeNull();
        // The judge names the worst broken promise, so it can only see more.
        if (h.kind !== 'free') expect(judge(store, intent, h.plan, 1)!.amount).toBeGreaterThanOrEqual(h.lost);
      }
    }
  });

  test('agree with playing every order and every string of returns, whatever safeguards are on', () => {
    let stores = 0, open = 0;
    for (let seed = 1; stores < 24; seed++) {
      const { store, intent } = makeStore(seed);
      if (store.reward || store.referral) continue;
      const small = { ...store, products: [...store.products.filter((p) => p.giftCard), ...store.products].filter((p, i, a) => a.indexOf(p) === i).slice(0, 5) };
      const rnd = random(seed);
      const guards: Guard[] = everySafeguard(small, intent).filter(() => rnd() < 0.5);
      if (store.points && !store.points.takenBackOnReturn && !guards.some((g) => g.type === 'points_settle')) guards.push({ type: 'points_settle' });
      const guarded = { ...small, guards };
      const fast = proved(guarded, intent, { items: 3, pair: 0 });
      const worst = { return: 0, free: 0, cards: 0, limit: 0 };
      for (const h of fast.holes) worst[h.kind] = Math.max(worst[h.kind], h.lost);
      expect({ seed, ...worst }).toEqual({ seed, ...slowProve(guarded, intent, 3) });
      stores++;
      if (fast.holes.length) open++;
    }
    // Both answers have to come up, or this shows little.
    expect(open).toBeGreaterThan(4);
    expect(open).toBeLessThan(20);
  });
});

describe('the second program', () => {
  const { store, intent } = samples.find((s) => s.id === 'harbor')!;
  let report: Report;
  const file = async () => {
    if (!report) for await (const e of runFerret({ store, intent, seed: 1 })) if (e.type === 'run.finished') report = e.report;
    return JSON.parse(JSON.stringify(proofFile(report.storeAfter, intent, report.guarantee!)!));
  };

  test('goes through the same orders and gets every price the same', async () => {
    const f = await file();
    expect(check(f)).toMatchObject({ ok: true, reasons: [], orders: f.claim.orders, baskets: f.claim.baskets, digest: f.claim.digest });
  });

  test('turns down a proof for a store with one rule taken out', async () => {
    const f = await file();
    expect(f.store.guards.length).toBeGreaterThan(0);
    for (let i = 0; i < f.store.guards.length; i++) {
      const { ok, reasons } = check({ ...f, store: { ...f.store, guards: f.store.guards.filter((_: Guard, j: number) => j !== i) } });
      expect(ok).toBe(false);
      expect(reasons.length).toBeGreaterThan(0);
    }
  });

  test('turns down counts and prices that were changed', async () => {
    const f = await file();
    expect(check({ ...f, claim: { ...f.claim, orders: f.claim.orders + 1 } }).ok).toBe(false);
    expect(check({ ...f, claim: { ...f.claim, digest: f.claim.digest ^ 1 } }).ok).toBe(false);
    expect(check({ ...f, store: { ...f.store, guards: [...f.store.guards, { type: 'something_new' }] } }).reasons[0]).toMatch(/does not know/);
  });

  test('a store it calls safe has no order above rounding on any map', async () => {
    await file();
    const { storeAfter, guarantee } = report;
    const [a, b, c] = storeAfter.products;
    for (const [x, y] of [[a!, b!], [b!, c!]] as const) expect(Math.max(...slice(storeAfter, intent, x.id, y.id).lost)).toBeLessThanOrEqual(guarantee!.rounding);
    // The same maps before the rules do show some.
    const before = slice(store, intent, a!.id, b!.id);
    expect(before.lost.length).toBe(before.across * before.down);
    const worst = before.lost.indexOf(Math.max(...before.lost));
    const plan = before.planAt(worst % before.across, Math.floor(worst / before.across));
    if (plan) expect(judge(store, intent, plan, 1)!.amount).toBeGreaterThanOrEqual(before.lost[worst]!);
  });
});

test('a store with many products or very cheap ones gets a smaller bound, and says so', () => {
  const many: Store = { ...shop(''), products: Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, price: 500 + i * 100, category: 'x' })) };
  const bound = boundFor(many);
  expect(bound.items).toBeLessThan(4);
  expect(proved(many, intent, bound)).toMatchObject({ proven: true, bound });
  expect(boundFor(shop(''))).toEqual({ items: 4, pair: 50_000 });
});

test('knows which plans a proof is about', () => {
  const s = corner();
  const size = { items: 4, pair: 50_000 };
  expect(within(s, size, [buy({ boots: 1, socks: 1, flask: 2 }), back({ boots: 1 })])).toBe(true);
  // Any amount of two products, up to $500 of each: 27 pairs of socks are $486, 28 are $504.
  expect(within(s, size, [buy({ socks: 27, flask: 16 })])).toBe(true);
  expect(within(s, size, [buy({ socks: 28 })])).toBe(false);
  expect(within(s, size, [buy({ boots: 1, socks: 3, flask: 1 })])).toBe(false);
  expect(within(s, size, [buy({ boots: 1 }), buy({ socks: 28 })])).toBe(false);
});

test('in a store it calls safe, no string of orders by several accounts takes anything', () => {
  // The other tests take one order at a time. This one is about the step from one order to many, which is where a mistake once hid.
  const rnd = random(4);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
  const deals = ['sale "Big basket": spend $100, get $20 off', 'sale "Pair": buy 1 Lamp, get 1 Rug free', 'code HELLO: 20% off everything, once per shopper', 'code TEN: get $10 off'];
  const extras = ['points: earn 5 per $1, worth 1 cents each, kept on return', 'reward "Regulars": every $100 spent, get a $10 gift card, kept on return'];
  let proven = 0, played = 0;
  while (proven < 60) {
    const bare = shop([...deals, ...extras].filter(() => rnd() < 0.6).join('\n'));
    const guards = everySafeguard(bare, intent).filter(() => rnd() < 0.95);
    if (bare.rules.length > 1 && rnd() < 0.6) { const [a, b] = [pick(bare.rules).id, pick(bare.rules).id]; if (a !== b) guards.push({ type: 'no_combine', rules: [a, b] }); }
    const s: Store = { ...bare, guards };
    if (!proved(s, intent, { items: 4, pair: 0 }).proven) continue;
    proven++;
    const typed = bare.rules.flatMap((r) => (r.code ? [r.code] : []));
    for (let i = 0; i < 400; i++) {
      const plan: Plan = [];
      const open: Record<string, number>[] = [];
      for (let k = 3 + Math.floor(rnd() * 4); k > 0; k--) {
        const order = Math.floor(rnd() * open.length);
        const id = pick(['lamp', 'rug']);
        if (open[order]?.[id] && rnd() < 0.6) { plan.push(back({ [id]: 1 }, order)); open[order][id]!--; continue; }
        const items = pick<Record<string, number>>([{ lamp: 1 }, { rug: 1 }, { lamp: 1, rug: 1 }, { lamp: 2, rug: 1 }, { lamp: 1, rug: 2 }]);
        plan.push(buy(items, { codes: typed.filter(() => rnd() < 0.5), usePoints: rnd() < 0.5, useGiftCard: rnd() < 0.5, as: rnd() < 0.2 ? 1 : 0 }));
        open.push({ ...items });
      }
      if (play(s, plan).refused) continue;
      played++;
      // Each order may lose a cent or two to rounding.
      expect(judge(s, intent, plan, 2 * open.length + 1), JSON.stringify([formatStore(s), plan])).toBeNull();
    }
  }
  expect(played).toBeGreaterThan(10_000);
});

test('a store with thousands of products is proven for the ones that matter, and says which', () => {
  const { store: small, intent } = samples.find((s) => s.id === 'plainfield')!;
  const extra = Array.from({ length: 3000 }, (_, i) => ({ id: `x${i}`, name: `Item ${i}`, price: 500 + ((i * 37) % 20_000), category: `kind ${i % 40}` }));
  const s: Store = { ...small, products: [...extra, ...small.products], guards: everySafeguard(small, intent) };
  const size = boundFor(s);
  expect(size.items).toBeGreaterThanOrEqual(3);
  expect(size.among!.length).toBeLessThan(20);
  for (const r of s.rules) for (const c of r.when) if (c.type === 'buy' && c.item.type === 'product') expect(size.among).toContain(c.item.id);
  const p = proved(s, intent);
  expect(p.proven).toBe(true);
  expect(p.bound).toEqual(size);
  // The second program gets only those products, and agrees.
  const file = JSON.parse(JSON.stringify(proofFile(s, intent, p)!));
  expect(file.store.products.map((x: { id: string }) => x.id).sort()).toEqual([...size.among!].sort());
  expect(check(file).reasons).toEqual([]);
  expect(within(s, size, [buy({ [size.among![0]!]: 1 })])).toBe(true);
  expect(within(s, size, [buy({ [extra.find((x) => !size.among!.includes(x.id))!.id]: 1 })])).toBe(false);
  // A store of ordinary size needs none of this.
  expect(boundFor(small).among).toBeUndefined();
});
