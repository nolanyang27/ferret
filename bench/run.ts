/**
 * npm run bench                 the 60 locked test stores (seeds 3001 to 3060)
 * npm run bench -- 1 24         any other range
 * Compares Ferret with random shoppers and a paper checklist, then attacks every repaired store again.
 * With FERRET_MODEL_KEY set it also runs Ferret with the model, on the same stores and the same budget of plans.
 */
import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { availableParallelism, cpus } from 'node:os';
import { compareNormal, normalPlans, ordinaryReturns } from '../src/agents/cashier.ts';
import { runFerret } from '../src/agents/run.ts';
import { judge } from '../src/core/promises.ts';
import type { Report, Store } from '../src/core/types.ts';
import { chatModel } from '../server/model.ts';
import { readSettings } from '../server/api.ts';
import { blanketFix, checklist, paperFix, KINDS, longLook, note, randomShoppers, type Found, type Kind } from './others.ts';
import { makeStore } from './stores.ts';

const FIRST = 3001;
const COUNT = 60;

interface Row {
  id: string; seed: number;
  truth: Kind[]; looked: number;
  ferret: { found: Kind[]; status: Report['status']; worst: number; plans: number; ms: number; guards: string[]; choice: string | null };
  random: Kind[]; checklist: Kind[];
  /** The repaired store, attacked again by the long look and rung up with orders the run never saw. */
  repaired: { stillLeaks: Found; freshOrders: number; same: number; more: number; less: number } | null;
  /** The same two questions for a store fixed from the checklist alone. */
  paper: { stillLeaks: Kind[]; freshOrders: number; more: number };
  /** Every safeguard at once, looked at as hard as Ferret's repair is. */
  blanket: { stillLeaks: Kind[]; freshOrders: number; more: number; rules: number };
  /** Plain orders already past the owner's limit, and how many each repair makes dearer. Not part of freshOrders. */
  overLimit: { orders: number; ferret: number; blanket: number; paper: number };
  /** Ordinary shoppers who send one item back: how many get less, or are refused. */
  returns: Record<'ferret' | 'blanket', { tried: number; less: number; refused: number }>;
  model: { found: Kind[]; calls: number; extraLeaks: number; ms: number } | null;
}

const kinds = (f: Found) => KINDS.filter((k) => f[k]);
const ferret = async (seed: number, withModel: boolean): Promise<Report> => {
  const t = makeStore(seed);
  const { model, modelCalls } = readSettings(process.env);
  for await (const e of runFerret({ store: t.store, intent: t.intent, seed: 1, model: withModel ? chatModel(model!) : null, modelCalls })) if (e.type === 'run.finished') return e.report;
  throw new Error('no report');
};

async function measure(seed: number): Promise<Row> {
  const { id, store, intent } = makeStore(seed);
  const report = await ferret(seed, false);
  const found: Found = {};
  for (const l of report.leaks) note(found, store, intent, l.plan);
  const chance = randomShoppers(store, intent, seed + 5, report.plansTried);
  const long = longLook(store, intent, seed + 90_000);
  const truth = KINDS.filter((k) => long.found[k] || found[k] || chance[k]);
  const list = checklist(store, intent);

  const { plans: orders, overLimit: past } = normalPlans(store, intent, seed + 4242);
  let repaired: Row['repaired'] = null;
  if (report.patch) {
    const after = longLook(report.storeAfter, intent, seed + 70_000).found;
    const fresh = compareNormal(store, report.storeAfter, orders);
    repaired = { stillLeaks: after, freshOrders: fresh.orders, same: fresh.same, more: fresh.more, less: fresh.less };
  }
  const paperStore = paperFix(store, intent);
  const paperOrders = compareNormal(store, paperStore, orders);
  const paper = { stillLeaks: kinds(longLook(paperStore, intent, seed + 70_000, 0.3).found), freshOrders: paperOrders.orders, more: paperOrders.more };
  const blanketStore = blanketFix(store, intent);
  const blanketOrders = compareNormal(store, blanketStore, orders);
  const blanket = { stillLeaks: truth.length ? kinds(longLook(blanketStore, intent, seed + 70_000).found) : [], freshOrders: blanketOrders.orders, more: blanketOrders.more, rules: blanketStore.guards.length };
  const dearer = (after: Store) => compareNormal(store, after, past).more;
  const overLimit = { orders: past.length, ferret: dearer(report.storeAfter), blanket: dearer(blanketStore), paper: dearer(paperStore) };
  const back = (after: Store) => { const { tried, less, refused } = ordinaryReturns(store, after, seed + 99); return { tried, less, refused }; };
  const returns = { ferret: back(report.storeAfter), blanket: back(blanketStore) };
  let model: Row['model'] = null;
  if (readSettings(process.env).model) {
    const r = await ferret(seed, true);
    const f: Found = {};
    for (const l of r.leaks) note(f, store, intent, l.plan);
    model = { found: kinds(f), calls: r.model.calls, extraLeaks: r.leaks.filter((l) => l.foundBy === 'model' && judge(store, intent, l.plan)).length, ms: r.ms };
  }
  return {
    id, seed, truth, looked: long.plans,
    ferret: { found: kinds(found), status: report.status, worst: report.worstBefore, plans: report.plansTried, ms: report.ms, guards: report.patch?.text ?? [], choice: report.choice?.reason ?? null },
    random: kinds(chance), checklist: KINDS.filter((k) => list[k]), repaired, paper, blanket, overLimit, returns, model,
  };
}

if (process.send) {
  process.on('message', async (seed: number) => { process.send!(await measure(seed)); });
} else {
  const [from = FIRST, count = COUNT] = process.argv.slice(2).map(Number);
  const began = Date.now();
  const todo = Array.from({ length: count }, (_, i) => from + i);
  const rows: Row[] = [];
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), count) }, () => new Promise<void>((done, fail) => {
    const child = fork(new URL(import.meta.url));
    const next = () => { const s = todo.shift(); if (s === undefined) { child.disconnect(); done(); } else child.send(s); };
    child.on('message', (row) => { rows.push(row as Row); next(); });
    child.on('exit', (code) => { if (code) fail(new Error(`A worker stopped with code ${code}.`)); });
    next();
  })));
  rows.sort((a, b) => a.seed - b.seed);

  const tally = (of: (r: Row) => Kind[]) => {
    let hit = 0, missed = 0, falseAlarm = 0;
    for (const r of rows) for (const k of KINDS) {
      const says = of(r).includes(k), is = r.truth.includes(k);
      if (is && says) hit++; else if (is) missed++; else if (says) falseAlarm++;
    }
    return { found: hit, of: hit + missed, falseAlarms: falseAlarm };
  };
  const leaky = rows.filter((r) => r.truth.length);
  const clean = rows.filter((r) => !r.truth.length);
  const fixed = rows.filter((r) => r.ferret.status === 'fixed');
  const mended = rows.filter((r) => r.repaired);
  const sum = (f: (r: Row) => number) => rows.reduce((n, r) => n + f(r), 0);
  const middle = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
  const customers = (of: Row[]) => ({
    stores: of.length, freshNormalOrders: of.reduce((n, r) => n + r.repaired!.freshOrders, 0), returns: of.reduce((n, r) => n + r.returns.ferret.tried, 0),
    ferret: { ordersCostMore: of.reduce((n, r) => n + r.repaired!.more, 0), returnsGetLess: of.reduce((n, r) => n + r.returns.ferret.less, 0), refused: of.reduce((n, r) => n + r.returns.ferret.refused, 0) },
    blanket: { ordersCostMore: of.reduce((n, r) => n + r.blanket.more, 0), returnsGetLess: of.reduce((n, r) => n + r.returns.blanket.less, 0), refused: of.reduce((n, r) => n + r.returns.blanket.refused, 0) },
  });
  const summary = {
    stores: rows.length, seeds: [from, from + count - 1], leaky: leaky.length, clean: clean.length,
    ferret: tally((r) => r.ferret.found), randomShoppers: tally((r) => r.random), checklist: tally((r) => r.checklist),
    cleanStoresLeftAlone: clean.filter((r) => r.ferret.status === 'no_leak').length,
    ended: { fixed: fixed.length, needsOwner: rows.filter((r) => r.ferret.status === 'needs_choice').length, noLeak: rows.filter((r) => r.ferret.status === 'no_leak').length },
    fixedStoresThatHeld: fixed.filter((r) => kinds(r.repaired!.stillLeaks).length === 0).length,
    paperFix: {
      leakyStoresClosed: leaky.filter((r) => r.paper.stillLeaks.length === 0).length,
      storesWhereNormalOrdersCostMore: rows.filter((r) => r.paper.more > 0).length,
      normalOrdersThatCostMore: sum((r) => r.paper.more), ofOrders: sum((r) => r.paper.freshOrders),
      // The same comparison on only the stores Ferret changed, to set beside freshNormalOrders.
      onStoresFerretChanged: { more: mended.reduce((n, r) => n + r.paper.more, 0), ofOrders: mended.reduce((n, r) => n + r.paper.freshOrders, 0) },
    },
    blanketFix: {
      leakyStoresClosed: leaky.filter((r) => r.blanket.stillLeaks.length === 0).length,
      onStoresFerretChanged: { more: mended.reduce((n, r) => n + r.blanket.more, 0), ofOrders: mended.reduce((n, r) => n + r.blanket.freshOrders, 0) },
      // Where both have an answer: how many rules each one adds.
      onStoresFerretCalledFixed: { stores: fixed.length, ferretRules: fixed.reduce((n, r) => n + r.ferret.guards.length, 0), blanketRules: fixed.reduce((n, r) => n + r.blanket.rules, 0), closedByBlanket: fixed.filter((r) => r.blanket.stillLeaks.length === 0).length },
      // On those same stores, and on the ones Ferret handed to the owner: does either one cost customers more?
      customers: { onStoresFerretCalledFixed: customers(fixed), onStoresLeftToTheOwner: customers(mended.filter((r) => r.ferret.status === 'needs_choice')) },
      // The owner's own rule breaks the owner's own limit. Ferret asks. The blanket overrides one of the two without saying so.
      ownerNeverAsked: rows.filter((r) => r.ferret.choice?.includes('past your own limit') && r.blanket.stillLeaks.length === 0).length,
    },
    ordersAlreadyPastTheLimit: { orders: mended.reduce((n, r) => n + r.overLimit.orders, 0), moreWithFerret: mended.reduce((n, r) => n + r.overLimit.ferret, 0), moreWithBlanket: mended.reduce((n, r) => n + r.overLimit.blanket, 0), moreWithChecklist: mended.reduce((n, r) => n + r.overLimit.paper, 0) },
    ordinaryReturns: Object.fromEntries((['ferret', 'blanket'] as const).map((who) => [who, {
      returns: mended.reduce((n, r) => n + r.returns[who].tried, 0), getLess: mended.reduce((n, r) => n + r.returns[who].less, 0), refused: mended.reduce((n, r) => n + r.returns[who].refused, 0),
    }])),
    freshNormalOrders: { orders: sum((r) => r.repaired?.freshOrders ?? 0), same: sum((r) => r.repaired?.same ?? 0), more: sum((r) => r.repaired?.more ?? 0), less: sum((r) => r.repaired?.less ?? 0), stores: mended.length },
    longLookPlans: sum((r) => r.looked), middleRunMs: middle(rows.map((r) => r.ferret.ms)), slowestRunMs: Math.max(...rows.map((r) => r.ferret.ms)),
    model: rows.every((r) => r.model) ? { ...tally((r) => r.model!.found), extraLeaks: sum((r) => r.model!.extraLeaks), calls: sum((r) => r.model!.calls) } : 'not yet measured',
    tookSeconds: Math.round((Date.now() - began) / 1000), machine: `${cpus().length} x ${cpus()[0]?.model.trim()}`, node: process.version,
  };
  console.log(JSON.stringify(summary, null, 2));
  for (const r of rows) {
    const missed = r.truth.filter((k) => !r.ferret.found.includes(k));
    if (missed.length) console.log(`MISSED ${r.id}: ${missed.join(', ')}`);
    if (r.ferret.status === 'fixed' && kinds(r.repaired!.stillLeaks).length) console.log(`DID NOT HOLD ${r.id}: ${JSON.stringify(r.repaired!.stillLeaks)}`);
    if (r.ferret.status === 'needs_choice') console.log(`ASKS ${r.id}: ${r.ferret.choice ?? 'no reason'} Still open: ${JSON.stringify(r.repaired?.stillLeaks ?? {})}`);
    if (r.repaired?.more) console.log(`COST MORE ${r.id}: ${r.repaired.more} of ${r.repaired.freshOrders} fresh normal orders`);
  }
  if (from === FIRST && count === COUNT) writeFileSync(new URL('./result.json', import.meta.url), `${JSON.stringify({ summary, rows }, null, 1)}\n`);
}
