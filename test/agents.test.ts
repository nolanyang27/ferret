import { describe, expect, test } from 'vitest';
import { compareNormal, normalPlans, ordinaryReturns } from '../src/agents/cashier.ts';
import { candidateFixes, everySafeguard } from '../src/agents/fixer.ts';
import { runFerret, type RunOptions } from '../src/agents/run.ts';
import { AGENT_TOOLS, issue, Toolbelt } from '../src/agents/tools.ts';
import { approve, patchHash } from '../src/agents/approve.ts';
import { makeDeepStore } from '../bench/deep.ts';
import { makeStore } from '../bench/stores.ts';
import { parseRules, parseStore } from '../src/core/language.ts';
import { samples } from '../src/core/samples.ts';
import { hunt } from '../src/core/search.ts';
import { judge } from '../src/core/promises.ts';
import type { Intent, Report, Rule, RunEvent, Store } from '../src/core/types.ts';
import { back, big, bootsSocks, buy, store, ten, wants } from './fixtures.ts';

const run = async (s: Store, intent: Intent = wants, over: Partial<RunOptions> = {}) => {
  const events: RunEvent[] = [];
  for await (const e of runFerret({ store: s, intent, seed: 7, effort: 0.4, ...over })) events.push(e);
  const last = events.at(-1)!;
  if (last.type !== 'run.finished') throw new Error('run did not finish');
  return { events, report: last.report as Report };
};
const percentCode = (id: string, off: number): Rule => ({ id, name: id.toUpperCase(), code: id.toUpperCase(), when: [], then: { type: 'percent', off, on: { type: 'any' } } });

describe('cashier', () => {
  const s = store({ rules: [bootsSocks, big, ten], shipping: 600 });
  test('normal orders are repeatable, plentiful and break no promise', () => {
    const { plans } = normalPlans(s, wants, 3);
    expect(plans.length).toBeGreaterThan(500);
    expect(plans).toEqual(normalPlans(s, wants, 3).plans);
    expect(plans.every((p) => judge(s, wants, p) === null)).toBe(true);
    expect(plans.some((p) => p.some((x) => x.do === 'return'))).toBe(true);
  });
  test('sees a price that moved, to the cent', () => {
    const plans = [[buy({ boots: 1 })], [buy({ boots: 1 }, { codes: ['TEN'] })]];
    const r = compareNormal(s, { ...s, guards: [{ type: 'no_combine', rules: ['big', 'ten'] }] }, plans);
    expect(r).toMatchObject({ orders: 2, same: 1 });
    expect(r.changed[0]).toMatchObject({ before: 9600, after: 10600 });
  });
});

describe('ordinary returns', () => {
  test('says how many shoppers who send one item back get less or are refused', () => {
    const s = store({ rules: [bootsSocks] });
    expect(ordinaryReturns(s, s, 1)).toMatchObject({ tried: 2000, same: 2000, less: 0, refused: 0, typicalLess: 0 });
    const r = ordinaryReturns(s, { ...s, guards: [{ type: 'recheck', rule: 'bs' }] }, 1);
    expect(r.less).toBeGreaterThan(20);
    expect(r.same + r.less + r.refused).toBe(2000);
    expect(r.typicalLess).toBe(1800);
  });
});

describe('the sample of normal orders', () => {
  test('is shown where money changed hands, not where everything went back', () => {
    const s = store({ rules: [bootsSocks] });
    const r = compareNormal(s, s, normalPlans(s, wants, 3).plans);
    expect(r.sample).toHaveLength(60);
    expect(r.sample.every((o) => o.before > 0)).toBe(true);
  });
});

describe('tools', () => {
  test('no agent may install, and only the Fixer may propose', () => {
    for (const role of ['shopper', 'fixer', 'auditor', 'cashier'] as const) expect(AGENT_TOOLS[role]).not.toContain('install');
    const log: string[] = [];
    const belt = new Toolbelt(issue('shopper'), store(), wants, (e) => log.push(e.type));
    expect(belt.may('install')).toBe(false);
    expect(belt.may('propose_rule')).toBe(false);
    expect(log).toEqual(['tool.denied', 'tool.denied']);
  });
});

describe('fixer', () => {
  test('offers one-line fixes before longer ones, and only ones that stop the trick', () => {
    const s = store({ rules: [bootsSocks] });
    const plan = [buy({ boots: 1, socks: 1 }), back({ boots: 1 })];
    const sizes = candidateFixes(s, wants, { plan, rules: ['bs'], promise: 'earned_after_return' }).map((c) => c.guards.length);
    expect(sizes.length).toBeGreaterThan(0);
    expect([...sizes].sort((a, b) => a - b)).toEqual(sizes);
    for (const c of candidateFixes(s, wants, { plan, rules: ['bs'], promise: 'earned_after_return' })) {
      expect(judge({ ...s, guards: c.guards }, wants, plan)).toBeNull();
    }
  });
});

describe('the whole loop', () => {
  test('robs the store, repairs it, and normal customers pay the same', async () => {
    const { events, report } = await run(store({ rules: [bootsSocks] }));
    expect(report.status).toBe('fixed');
    expect(report.worstBefore).toBe(1800);
    expect(report.worstAfter).toBe(0);
    expect(report.normal.orders).toBeGreaterThan(200);
    expect(report.normal.same).toBe(report.normal.orders);
    expect(report.patch?.text).toEqual(['on return, take back "Boots bring socks" if it is no longer earned']);
    expect(report.replay?.netPaid).toBe(1800);
    expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i));
    const passed = events.findIndex((e) => e.type === 'fix.passed');
    const checks = events.slice(0, passed).filter((e) => e.type === 'check.result').slice(-3);
    expect(checks.map((e) => e.type === 'check.result' && e.result.check)).toEqual(['leak_gone', 'normal_same', 'no_new_leak']);
  });
  test('never says fixed while its own last attack still finds a leak', async () => {
    // Practice store 8: one gift-code trick had no fix, and a second one of the same kind was then skipped without a word.
    const { store: s, intent } = makeStore(8);
    const { report } = await run(s, intent, { seed: 1, effort: 1 });
    const bookmark = [buy({ novel: 1, bookmark: 1, atlas: 1 }, { codes: ['GIFT'] }), back({ bookmark: 1 })];
    expect(judge(s, intent, bookmark)).not.toBeNull();
    expect(report.status === 'fixed' && judge(report.storeAfter, intent, bookmark) !== null).toBe(false);
  }, 30_000);
  test('when only a rule that costs a normal customer would help, offers that rule, and taking it closes the store', async () => {
    // Practice store 23: gift cards count toward the reward. Someone who buys one honestly would get their thank-you an order later.
    const { store: s, intent } = makeDeepStore(23);
    const { report } = await run(s, intent, { seed: 1, effort: 1 });
    expect(report.status).toBe('needs_choice');
    const pick = report.choice!.options.map((o) => o.pick).find((x) => x?.kind === 'guards');
    if (pick?.kind !== 'guards') throw new Error('no rule on offer');
    const { report: then } = await run({ ...s, guards: [...s.guards, ...pick.guards] }, intent, { seed: 1, effort: 1 });
    expect(['fixed', 'no_leak']).toContain(then.status);
  });
  test('closes the trick it can close, and asks only about the part that is the owner’s', async () => {
    // The deal is 40% off with no trick at all, and it can also be kept after a return. Only the first is a question.
    const { store: s } = parseStore('store "Corner Shop"\nproduct "Tea" $8 drinks\nproduct "Cup" $12 cups\nsale "Cup deal": buy 1 Cup, get 1 Tea free');
    const { report } = await run(s, { words: '', promises: [{ type: 'earned_after_return', except: [] }, { type: 'max_off', percent: 35 }] }, { seed: 1, effort: 1 });
    expect(report.patch?.text).toEqual(['on return, take back "Cup deal" if it is no longer earned']);
    expect(report).toMatchObject({ status: 'needs_choice', worstAfter: 100, choice: { leak: { contradiction: true, amount: 100 } } });
    expect(report.worstBefore).toBeGreaterThanOrEqual(800);
  }, 30_000);
  test('before giving up, tries every safeguard together and keeps only the ones it needs', async () => {
    // Practice store 2: no single rule stops the last trick, but a set of them does, and no normal order moves.
    const { store: s, intent } = makeStore(2);
    const { report } = await run(s, intent, { seed: 1, effort: 1 });
    expect(report.status).toBe('fixed');
    expect(report.normal.more).toBe(0);
    expect(report.patch!.guards.length).toBeLessThan(everySafeguard(s, intent).length);
  }, 30_000);
  test('leaves a sound store alone', async () => {
    const { report } = await run(store({ rules: [{ ...ten, then: { type: 'percent', off: 10, on: { type: 'category', id: 'shoes' } } }] }));
    expect(report).toMatchObject({ status: 'no_leak', patch: null, leaks: [], worstBefore: 0 });
  });
  test('turns down a fix that would charge normal customers more', async () => {
    // Two codes that are fine together on their own, and too deep once the sale joins in.
    const s = store({ products: store().products.filter((p) => !p.giftCard), rules: [{ ...big, then: { type: 'amount', off: 3500 } }, percentCode('a', 20), percentCode('b', 20)] });
    const { report } = await run(s, { words: '', promises: [{ type: 'max_off', percent: 45 }] });
    expect(report.status).toBe('fixed');
    expect(report.fixes.some((f) => f.status === 'rejected' && f.checks.at(-1)?.check === 'normal_same')).toBe(true);
    expect(report.patch?.text).toEqual(['nobody gets more than 45% off what they keep']);
  });
  test('closes several leaks with no more rules than it needs', async () => {
    const s = store({ rules: [bootsSocks, big, { ...ten, oncePerShopper: true }], shipping: 600, points: { perDollar: 5, centsPerPoint: 1, takenBackOnReturn: true } });
    const { report } = await run(s);
    expect(report.status).toBe('fixed');
    expect(report.worstAfter).toBe(0);
    expect(report.leaks.length).toBeGreaterThan(2);
    for (const l of report.leaks) expect(judge(report.storeAfter, wants, l.plan)).toBeNull();
    const guards = report.patch!.guards;
    guards.forEach((_, i) => {
      const fewer = { ...s, guards: guards.filter((__, j) => j !== i) };
      expect(report.leaks.some((l) => judge(fewer, wants, l.plan))).toBe(true);
    });
  });
  test('a repaired store holds against a longer hunt it has never seen', async () => {
    const s = store({ products: store().products.filter((p) => !p.giftCard), rules: [{ ...big, then: { type: 'amount', off: 3500 } }, percentCode('a', 20), percentCode('b', 20)] });
    const { report } = await run(s, wants);
    expect(report.status).toBe('fixed');
    const it = hunt(report.storeAfter, wants, { budget: 40000, seed: 999, mutate: 0.5 });
    let n = it.next();
    while (!n.done) n = it.next();
    expect(n.value.leaks.map((l) => l.headline)).toEqual([]);
  });
  test('asks the owner when their own rule breaks their own promise', async () => {
    const s = store({ rules: [{ id: 'deep', name: 'Clearance', when: [], then: { type: 'percent', off: 70, on: { type: 'product', id: 'boots' } } }] });
    const { report } = await run(s);
    expect(report.status).toBe('needs_choice');
    expect(report.choice?.reason).toMatch(/Clearance/);
  });
  test('a rule added after an approval is judged on orders the store still takes', async () => {
    // Trailhead refuses some returns once its first fix is live. Those are not orders the next fix made dearer.
    const { store: s, intent } = samples[0]!;
    const first = (await run(s, intent, { seed: 1, effort: 1 })).report;
    const live = await approve(s, first, first.patch!.hash);
    if (!live.ok) throw new Error(live.reason);
    const { rules } = parseRules('sale "Mug gift": buy 1 Rain Jacket, get 1 Camp Mug free', live.store);
    const { report } = await run({ ...live.store, rules: [...live.store.rules, ...rules] }, intent, { seed: 1, effort: 1 });
    expect(report.status).toBe('fixed');
    expect(report.normal.more).toBe(0);
  }, 30_000);
  test('what the owner can choose is something Ferret can carry out', async () => {
    const { store: s, intent } = samples.find((x) => x.id === 'lastcall')!;
    const { report } = await run(s, intent, { seed: 1, effort: 1 });
    const picks = report.choice!.options.map((o) => o.pick!);
    expect(picks.map((p) => p.kind)).toEqual(['limit', 'guards']);
    // Raising the limit that far settles the question.
    const raised = { ...intent, promises: intent.promises.map((p) => (p.type === 'max_off' && picks[0]!.kind === 'limit' ? { ...p, percent: picks[0]!.percent } : p)) };
    expect(judge(s, raised, report.choice!.leak.plan)).toBeNull();
    // The rule comes with the others on offer, under its own hash.
    const added = await approve(s, report, picks[1]!.kind === 'guards' ? picks[1]!.hash : '');
    expect(added.ok && added.store.guards).toEqual([...report.patch!.guards, { type: 'cap', percent: 50 }]);
    expect(added.ok && judge(added.store, intent, report.choice!.leak.plan)).toBeNull();
  }, 30_000);
  test('stops when told to', async () => {
    const stop = new AbortController();
    const events: RunEvent[] = [];
    for await (const e of runFerret({ store: store({ rules: [bootsSocks] }), intent: wants, seed: 1, signal: stop.signal })) {
      events.push(e);
      if (e.type === 'search.progress') stop.abort();
    }
    expect(events.at(-1)).toMatchObject({ type: 'run.finished', report: { status: 'stopped', patch: null } });
  });
  test('tries remembered leaks first', async () => {
    const plan = [buy({ boots: 1, socks: 1 }), back({ boots: 1 })];
    const memory = [{ id: 'm1', storeId: 't', plan, promise: 'earned_after_return' as const, amount: 1800, headline: '', firstSeen: '', closedBy: null }];
    const { events } = await run(store({ rules: [bootsSocks] }), wants, { memory });
    expect(events.find((e) => e.type === 'memory.replayed')).toMatchObject({ total: 1, stillWork: 1, via: 'memory' });
  });
});

describe('approval', () => {
  test('installs exactly the patch that was shown, and nothing else', async () => {
    const s = store({ rules: [bootsSocks] });
    const { report } = await run(s);
    const ok = await approve(s, report, report.patch!.hash);
    expect(ok.ok && ok.store.guards).toEqual(report.patch!.guards);
    expect((await approve(s, report, 'nope')).ok).toBe(false);
    expect((await approve({ ...s, shipping: 999 }, report, report.patch!.hash)).ok).toBe(false);
    const tampered = { ...report, patch: { ...report.patch!, guards: [] } };
    expect((await approve(s, tampered, report.patch!.hash)).ok).toBe(false);
    expect(await patchHash(s, report.patch!.guards)).toBe(report.patch!.hash);
  });
});
