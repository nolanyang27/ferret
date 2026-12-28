/**
 * The whole loop on a real store:
 * 1. start Vendure and read its live promotions,  2. let the agents find leaks and write guards,
 * 3. carry out every leak for real,               4. install the guards as a plugin and restart,
 * 5. try every leak again, and ring up the same normal orders on both stores.
 */
import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { normalPlans } from '../src/agents/cashier.ts';
import { runFerret } from '../src/agents/run.ts';
import { play } from '../src/core/engine.ts';
import { formatStore, money } from '../src/core/language.ts';
import { describeLeak } from '../src/core/leak.ts';
import { judge } from '../src/core/promises.ts';
import { mutate, random } from '../src/core/search.ts';
import type { Intent, Leak, Plan, Report } from '../src/core/types.ts';
import type { Installed } from './refund-guard.ts';
import { toInstalled, VendureShop, type Bought } from './shop.ts';
import { products, promotions } from './trailhead.ts';

const intent: Intent = {
  words: 'A discount must still be earned after a return, nobody gets more than 35% off, and a welcome is for one person.',
  promises: [{ type: 'earned_after_return', except: [] }, { type: 'no_free_money' }, { type: 'max_off', percent: 35 }, { type: 'one_each' }],
};
const NORMAL = Number(process.env.NORMAL ?? 200);
const RANDOM = Number(process.env.RANDOM_PLANS ?? 200);

const shop = new VendureShop(null, 3051);
await shop.open(products, promotions);
const store = await shop.read('Trailhead on Vendure');
console.log(formatStore(store));

let report!: Report;
for await (const e of runFerret({ store, intent, seed: 1 })) {
  if (e.type === 'fix.proposed') console.log(`  fixer: ${e.fix.text.join(' + ')}`);
  if (e.type === 'check.result') console.log(`    ${e.result.pass ? 'ok  ' : 'FAIL'} ${e.result.detail}`);
  if (e.type === 'run.finished') report = e.report;
}

// Real orders: the leaks, then normal customers, then random plans to test our model of the store against the store.
const pick = <T,>(xs: T[], n: number) => xs.filter((_, i) => i % Math.max(1, Math.floor(xs.length / n)) === 0).slice(0, n);
const rnd = random(11);
const normal = pick(normalPlans(store, intent, 1).plans, NORMAL);
const odd: Plan[] = [];
while (odd.length < RANDOM) {
  let p = normal[Math.floor(rnd() * normal.length)]!;
  for (let i = 0; i < 3; i++) p = mutate(p, store, rnd, true);
  if (!play(store, p).refused) odd.push(p);
}
// Some tricks turned up in a half-repaired copy. Here each one is told as it works in the store as it came, once for each kind.
const tricks = new Map<string, Leak>();
for (const l of report.leaks) {
  const f = judge(store, intent, l.plan);
  const now = f && describeLeak(store, intent, l.plan, f, l.foundBy);
  if (now && now.amount > (tricks.get(now.id)?.amount ?? 0)) tricks.set(now.id, now);
}
const tried = [...tricks.values()].sort((a, b) => b.amount - a.amount);
const everyone = [...tried.map((l) => l.plan), ...normal, ...odd];
await shop.close();

/** Each store runs in processes of its own. The plans are dealt out between them. */
const HANDS = Number(process.env.HANDS ?? 2);
let port = 3060;
const ringUp = async (guards: Installed | null): Promise<Bought[]> => {
  const hands = await Promise.all(Array.from({ length: HANDS }, (_, h) => new Promise<Bought[]>((resolve, reject) => {
    const child = fork(new URL('./play-all.ts', import.meta.url));
    child.once('message', (bought) => resolve(bought as Bought[]));
    child.once('exit', (code) => { if (code) reject(new Error(`A store stopped with code ${code}.`)); });
    child.send({ plans: everyone.filter((_, i) => i % HANDS === h), guards, port: port++ });
  })));
  return everyone.map((_, i) => hands[i % HANDS]![Math.floor(i / HANDS)]!);
};
const [real, fixed] = await Promise.all([ringUp(null), ringUp(toInstalled(report.patch!.guards, store))]);

const guarded = report.storeAfter;
const rows = everyone.map((plan, i) => ({ plan, was: real[i]!, now: fixed[i]!, modelWas: play(store, plan), modelNow: play(guarded, plan) }));
const leaks = rows.slice(0, tried.length).map((r, i) => ({
  headline: tried[i]!.headline, model: tried[i]!.amount,
  realLoss: tried[i]!.shouldPay - r.was.cash, realLossAfter: r.now.refused ? 0 : tried[i]!.shouldPay - r.now.cash, after: r.now.refused ?? r.now.steps.join(', '), steps: r.was.steps.join(', '),
}));
const ringed = rows.slice(tried.length, tried.length + normal.length);
const agree = (off: number) => rows.filter((r) => Math.abs(r.was.cash - r.modelWas.cash) <= off).length;
const agreeNow = (off: number) => rows.filter((r) => Math.abs(r.now.cash - r.modelNow.cash) <= off && !!r.now.refused === !!r.modelNow.refused).length;
const result = {
  vendure: '3.9.0', guards: report.patch!.text, leaks,
  proof: report.guarantee && { proven: report.guarantee.proven, orders: report.guarantee.orders, baskets: report.guarantee.baskets, rounding: report.guarantee.rounding },
  normalOrders: { orders: ringed.length, same: ringed.filter((r) => r.was.cash === r.now.cash && !r.now.refused).length },
  model: { plans: rows.length, exact: agree(0), withinThreeCents: agree(3), afterFixExact: agreeNow(0), afterFixWithinThreeCents: agreeNow(3) },
};
for (const l of leaks) console.log(`${l.headline}\n   real store: ${l.steps}. Loses ${money(l.realLoss)}. With the guards: ${l.after}. Loses ${money(l.realLossAfter)}.`);
console.log(JSON.stringify({ ...result, leaks: undefined }, null, 2));
const far = rows.filter((r) => Math.abs(r.was.cash - r.modelWas.cash) > 3 || Math.abs(r.now.cash - r.modelNow.cash) > 3).slice(0, 5);
for (const f of far) console.log('DIFFERS', JSON.stringify(f.plan), f.was, f.modelWas.cash, f.now, f.modelNow.cash, f.modelNow.refused);
// The app shows this run, so it gets a copy of its own.
for (const file of ['./result.json', '../src/app/vendure-run.json']) writeFileSync(new URL(file, import.meta.url), `${JSON.stringify(result, null, 2)}\n`);
process.exit(0);
