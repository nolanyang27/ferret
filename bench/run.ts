/**
 * npm run bench                 60 ordinary test stores (seeds 4001 to 4060)
 * npm run bench -- deep         60 stores whose deals already have the usual safeguards (seeds 4101 to 4160)
 * npm run bench -- 1 24 [deep]  any other range
 * Compares Ferret with random shoppers and a paper checklist, then attacks every repaired store again.
 * With FERRET_MODEL_KEY set it also runs Ferret with the model, on the same stores and the same budget of plans.
 */
import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { availableParallelism, cpus } from 'node:os';
import { check } from '../check/check.js';
import { compareNormal, normalPlans, ordinaryReturns } from '../src/agents/cashier.ts';
import { runFerret } from '../src/agents/run.ts';
import { judge } from '../src/core/promises.ts';
import { proofFile, prove } from '../src/core/prove.ts';
import type { Report, Store } from '../src/core/types.ts';
import { chatModel } from '../server/model.ts';
import { readSettings } from '../server/api.ts';
import { blanketFix, checklist, paperFix, KINDS, longLook, note, randomShoppers, type Found, type Kind } from './others.ts';
import { makeDeepStore } from './deep.ts';
import { makeStore } from './stores.ts';

const LOCKED = { ordinary: 4001, deep: 4101 };
const COUNT = 60;
const DEEP = process.argv.includes('deep') || process.env.BENCH_DEEP === '1';
const make = DEEP ? makeDeepStore : makeStore;

interface Row {
  id: string; seed: number;
  truth: Kind[]; looked: number;
  ferret: { found: Kind[]; status: Report['status']; worst: number; plans: number; ms: number; guards: string[]; choice: string | null; smaller: number | null; exact: boolean | null };
  /** The most one shopper with $500 took: by Ferret's long game before the fix, and by three longer ones after each fix. */
  heist: { before: number; afterFerret: number | null; afterBlanket: number };
  /** What the prover says about the store at the end, whether the second program agrees, and whether an attack ever beat a proof. */
  proof: { proven: boolean; withoutLimit: boolean; rounding: number; items: number; pair: number; orders: number; secondProgram: boolean | null; beaten: Found; pastTheSize: Found; tricksItFound: number; blanketProven: boolean; blanketLoses: number };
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
  /** When Ferret asks the owner: each answer on its card is picked in turn, Ferret runs again, and the result is attacked as hard as any other. */
  answers: { pick: string; status: Report['status']; stillLeaks: Found; rules: number }[];
  model: { found: Kind[]; calls: number; extraLeaks: number; ms: number } | null;
}

const finish = <T,>(it: Generator<unknown, T>): T => { for (;;) { const n = it.next(); if (n.done) return n.value; } };
const kinds = (f: Found) => KINDS.filter((k) => f[k]);
const ferret = async (seed: number, withModel: boolean): Promise<Report> => {
  const t = make(seed);
  const { model, modelCalls } = readSettings(process.env);
  for await (const e of runFerret({ store: t.store, intent: t.intent, seed: 1, model: withModel ? chatModel(model!) : null, modelCalls })) if (e.type === 'run.finished') return e.report;
  throw new Error('no report');
};

async function measure(seed: number): Promise<Row> {
  const { id, store, intent } = make(seed);
  const report = await ferret(seed, false);
  const found: Found = {};
  for (const l of report.leaks) note(found, store, intent, l.plan);
  const chance = randomShoppers(store, intent, seed + 5, report.plansTried);
  const long = longLook(store, intent, seed + 90_000);
  const truth = KINDS.filter((k) => long.found[k] || found[k] || chance[k]);
  const list = checklist(store, intent);

  const { plans: orders, overLimit: past } = normalPlans(store, intent, seed + 4242);
  let repaired: Row['repaired'] = null;
  let afterFerret: number | null = null;
  if (report.patch) {
    const again = longLook(report.storeAfter, intent, seed + 70_000);
    const after = again.found;
    afterFerret = again.most;
    const fresh = compareNormal(store, report.storeAfter, orders);
    repaired = { stillLeaks: after, freshOrders: fresh.orders, same: fresh.same, more: fresh.more, less: fresh.less };
  }
  const paperStore = paperFix(store, intent);
  const paperOrders = compareNormal(store, paperStore, orders);
  const paper = { stillLeaks: kinds(longLook(paperStore, intent, seed + 70_000, 0.3).found), freshOrders: paperOrders.orders, more: paperOrders.more };
  const blanketStore = blanketFix(store, intent);
  const blanketOrders = compareNormal(store, blanketStore, orders);
  const blanketAgain = truth.length ? longLook(blanketStore, intent, seed + 70_000) : null;
  const blanket = { stillLeaks: blanketAgain ? kinds(blanketAgain.found) : [], freshOrders: blanketOrders.orders, more: blanketOrders.more, rules: blanketStore.guards.length - store.guards.length };
  const dearer = (after: Store) => compareNormal(store, after, past).more;
  const overLimit = { orders: past.length, ferret: dearer(report.storeAfter), blanket: dearer(blanketStore), paper: dearer(paperStore) };
  const back = (after: Store) => { const { tried, less, refused } = ordinaryReturns(store, after, seed + 99); return { tried, less, refused }; };
  const returns = { ferret: back(report.storeAfter), blanket: back(blanketStore) };
  const answers: Row['answers'] = [];
  for (const { pick } of report.choice?.options ?? []) {
    if (!pick || pick.kind === 'leave') continue;
    const next = pick.kind === 'guards' ? { ...store, guards: [...store.guards, ...pick.guards] } : store;
    const wants = pick.kind === 'limit' ? { ...intent, promises: intent.promises.map((p) => (p.type === 'max_off' ? { ...p, percent: pick.percent } : p)) } : intent;
    let then!: Report;
    for await (const e of runFerret({ store: next, intent: wants, seed: 1 })) if (e.type === 'run.finished') then = e.report;
    answers.push({ pick: pick.kind === 'limit' ? `raise the limit to ${pick.percent}%` : report.choice!.leak.contradiction ? 'keep the limit' : 'take the rule', status: then.status, stillLeaks: longLook(then.storeAfter, wants, seed + 70_000).found, rules: then.storeAfter.guards.length - store.guards.length });
  }
  const g = report.guarantee!;
  const promised = { ...intent, promises: intent.promises.filter((p) => g.promises.includes(p.type)) };
  const file = proofFile(report.storeAfter, intent, g);
  const everything = finish(prove(blanketStore, promised));
  // A second long attack, from another starting point, only on what the proof promises. A theft in a bigger basket than it covers doesn't break it.
  const later = g.proven ? longLook(report.storeAfter, promised, seed + 50_000, 1, g.bound) : null;
  const proof: Row['proof'] = {
    proven: g.proven, withoutLimit: promised.promises.length < intent.promises.length, rounding: g.rounding, items: g.bound.items, pair: g.bound.pair, orders: g.orders,
    secondProgram: file && check(JSON.parse(JSON.stringify(file))).ok,
    beaten: later?.inside ?? {}, pastTheSize: Object.fromEntries(Object.entries(later?.found ?? {}).filter(([kind]) => !later!.inside[kind as Kind])),
    tricksItFound: report.caught?.length ?? 0, blanketProven: everything.proven, blanketLoses: everything.holes[0]?.lost ?? 0,
  };
  let model: Row['model'] = null;
  if (readSettings(process.env).model) {
    const r = await ferret(seed, true);
    const f: Found = {};
    for (const l of r.leaks) note(f, store, intent, l.plan);
    model = { found: kinds(f), calls: r.model.calls, extraLeaks: r.leaks.filter((l) => l.foundBy === 'model' && judge(store, intent, l.plan)).length, ms: r.ms };
  }
  return {
    id, seed, truth, looked: long.plans,
    ferret: { found: kinds(found), status: report.status, worst: report.worstBefore, plans: report.plansTried, ms: report.ms, guards: report.patch?.text ?? [], choice: report.choice?.reason ?? null, smaller: report.proof?.smaller ?? null, exact: report.proof?.complete ?? null },
    heist: { before: report.heist?.before.loss ?? 0, afterFerret, afterBlanket: blanketAgain?.most ?? 0 },
    random: kinds(chance), checklist: KINDS.filter((k) => list[k]), proof, repaired, paper, blanket, overLimit, returns, answers, model,
  };
}

if (process.send) {
  process.on('message', async (seed: number) => { process.send!(await measure(seed)); });
} else {
  const first = DEEP ? LOCKED.deep : LOCKED.ordinary;
  const [from = first, count = COUNT] = process.argv.slice(2).filter((a) => a !== 'deep').map(Number);
  const began = Date.now();
  const todo = Array.from({ length: count }, (_, i) => from + i);
  const rows: Row[] = [];
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), count) }, () => new Promise<void>((done, fail) => {
    const child = fork(new URL(import.meta.url), { env: { ...process.env, BENCH_DEEP: DEEP ? '1' : '0' } });
    const next = () => { const s = todo.shift(); if (s === undefined) { child.disconnect(); done(); } else child.send(s); };
    child.on('message', (row) => { rows.push(row as Row); console.error(`${rows.length} of ${count}: ${(row as Row).id} ${(row as Row).ferret.status}`); next(); });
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
    kind: DEEP ? 'deep' : 'ordinary', stores: rows.length, seeds: [from, from + count - 1], leaky: leaky.length, clean: clean.length,
    ferret: tally((r) => r.ferret.found), randomShoppers: tally((r) => r.random), checklist: tally((r) => r.checklist),
    cleanStoresLeftAlone: clean.filter((r) => r.ferret.status === 'no_leak').length,
    ended: { fixed: fixed.length, needsOwner: rows.filter((r) => r.ferret.status === 'needs_choice').length, noLeak: rows.filter((r) => r.ferret.status === 'no_leak').length },
    fixedStoresThatHeld: fixed.filter((r) => kinds(r.repaired!.stillLeaks).length === 0).length,
    leakyStoresClosed: { ferret: leaky.filter((r) => r.ferret.status === 'fixed' && kinds(r.repaired!.stillLeaks).length === 0).length, blanket: leaky.filter((r) => r.blanket.stillLeaks.length === 0).length, of: leaky.length },
    proof: {
      proven: rows.filter((r) => r.proof.proven && !r.proof.withoutLimit).length, provenApartFromTheOwnersLimit: rows.filter((r) => r.proof.proven && r.proof.withoutLimit).length, notProven: rows.filter((r) => !r.proof.proven).length,
      secondProgramAgrees: rows.filter((r) => r.proof.secondProgram).length, beatenByAnAttack: rows.filter((r) => kinds(r.proof.beaten).length > 0).length, theftsInBiggerBaskets: rows.filter((r) => kinds(r.proof.pastTheSize).length > 0).length,
      withNoRounding: rows.filter((r) => r.proof.proven && r.proof.rounding === 0).length, fullSize: rows.filter((r) => r.proof.proven && r.proof.items === 4 && r.proof.pair === 50_000).length,
      ordersChecked: sum((r) => (r.proof.proven ? r.proof.orders : 0)), storesWhereItFoundATrick: rows.filter((r) => r.proof.tricksItFound > 0).length,
      blanket: { proven: rows.filter((r) => r.proof.blanketProven).length, of: rows.length },
    },
    /** Ferret's question is answered one way, then the other. */
    afterTheOwnerAnswers: Object.fromEntries((['keep the limit', 'raise the limit', 'take the rule'] as const).map((a) => {
      const of = rows.flatMap((r) => r.answers.filter((x) => x.pick.startsWith(a)));
      return [a, { closed: of.filter((x) => kinds(x.stillLeaks).length === 0).length, of: of.length }];
    })),
    smallestSet: { shownToBeSmallest: fixed.filter((r) => r.ferret.exact).length, of: fixed.length, smallerSetsRuledOut: fixed.reduce((n, r) => n + (r.ferret.smaller ?? 0), 0) },
    longGame: {
      storesRobbed: rows.filter((r) => r.heist.before > 0).length, taken: sum((r) => r.heist.before), most: Math.max(...rows.map((r) => r.heist.before)),
      afterFerret: { stores: mended.length, robbed: mended.filter((r) => r.heist.afterFerret).length, taken: sum((r) => r.heist.afterFerret ?? 0) },
      afterBlanket: { stores: leaky.length, robbed: leaky.filter((r) => r.heist.afterBlanket).length, taken: leaky.reduce((n, r) => n + r.heist.afterBlanket, 0) },
    },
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
    if (!r.proof.proven || kinds(r.proof.beaten).length || kinds(r.proof.pastTheSize).length || r.proof.secondProgram === false) console.log(`PROOF ${r.id}: ${JSON.stringify(r.proof)}`);
    if (missed.length) console.log(`MISSED ${r.id}: ${missed.join(', ')}`);
    if (r.ferret.status === 'fixed' && kinds(r.repaired!.stillLeaks).length) console.log(`DID NOT HOLD ${r.id}: ${JSON.stringify(r.repaired!.stillLeaks)}`);
    if (r.ferret.status === 'needs_choice') console.log(`ASKS ${r.id}: ${r.ferret.choice ?? 'no reason'} Still open: ${JSON.stringify(r.repaired?.stillLeaks ?? {})}`);
    if (r.repaired?.more) console.log(`COST MORE ${r.id}: ${r.repaired.more} of ${r.repaired.freshOrders} fresh normal orders`);
  }
  if (from === first && count === COUNT) writeFileSync(new URL(DEEP ? './result-deep.json' : './result.json', import.meta.url), `${JSON.stringify({ summary, rows }, null, 1)}\n`);
}
