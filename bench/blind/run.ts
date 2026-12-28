/**
 * npm run bench:blind                 the 24 stores in stores.json, written by a helper that had not seen Ferret (GOALS.md)
 * node bench/blind/run.ts <folder>    the same test for another version of Ferret in that folder, judged by this one
 */
import { fork } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { check } from '../../check/check.js';
import { play } from '../../src/core/engine.ts';
import { formatStore, parseStore } from '../../src/core/language.ts';
import { judge } from '../../src/core/promises.ts';
import { proofFile } from '../../src/core/prove.ts';
import type { Intent, Plan, Promise_, Report, Store } from '../../src/core/types.ts';
import { blanketFix, longLook } from '../others.ts';

interface Step { do: 'buy' | 'return'; items: Record<string, number>; codes?: string[]; usePoints?: boolean; useGiftCard?: boolean; account?: number; invitedBy?: number; order?: number }
interface Blind { id: string; store: string; wants: { type: Promise_['type']; percent?: number }[]; robbable: boolean; theft: { wish: string; plan: Step[]; loss: number; how: string } | null; normal: Step[][] }

const from = process.argv[2] ?? '';
const root = from ? new URL(`file://${from}/`) : new URL('../../', import.meta.url);
const all: Blind[] = JSON.parse(readFileSync(new URL('./stores.json', import.meta.url), 'utf8'));

const toPlan = (store: Store, steps: Step[]): Plan => steps.map((s) => {
  const items = Object.fromEntries(Object.entries(s.items).map(([name, n]) => [store.products.find((p) => p.name === name)!.id, n]));
  if (s.do === 'return') return { do: 'return', order: s.order! - 1, items };
  return { do: 'buy', items, codes: s.codes ?? [], usePoints: !!s.usePoints, useGiftCard: !!s.useGiftCard, ...((s.account ?? 1) > 1 ? { as: s.account! - 1 } : {}), ...(s.invitedBy ? { invitedBy: s.invitedBy - 1 } : {}) };
});

async function measure(b: Blind) {
  const { store, problems } = parseStore(b.store);
  if (problems.length) throw new Error(`${b.id}: ${JSON.stringify(problems)}`);
  const intent: Intent = { words: '', promises: b.wants.map((w): Promise_ => (w.type === 'earned_after_return' ? { type: w.type, except: [] } : w.type === 'max_off' ? { type: w.type, percent: w.percent! } : { type: w.type })) };
  const { runFerret } = await import(new URL('src/agents/run.ts', root).href);
  const own = await import(new URL('src/core/language.ts', root).href);
  const read = own.parseStore(b.store);
  if (read.problems.length) return { id: b.id, robbable: b.robbable, status: 'cannot read this store' as const };
  let r!: Report;
  for await (const e of runFerret({ store: read.store, intent, seed: 1 })) if (e.type === 'run.finished') r = e.report;
  const after = r.storeAfter;
  const theft = b.theft && toPlan(store, b.theft.plan);
  const loses = (s: Store) => (theft ? judge(s, intent, theft, 1)?.amount ?? 0 : 0);
  const dearer = (s: Store) => b.normal.filter((n) => play(s, toPlan(store, n)).net > play(store, toPlan(store, n)).net || play(s, toPlan(store, n)).refused).length;
  const blanket = blanketFix(store, intent);
  const g = r.guarantee;
  const file = g && proofFile(after, intent, g);
  return {
    id: b.id, robbable: b.robbable, status: r.status, choice: r.choice?.reason ?? null,
    byHand: b.theft ? Math.round(b.theft.loss * 100) : 0, tillSays: loses(store),
    found: r.worstBefore, longGame: r.heist?.before.loss ?? 0, foundBy: r.leaks[0]?.foundBy ?? null, headline: r.leaks[0]?.headline ?? null,
    rules: after.guards.length - store.guards.length, stillLoses: loses(after), dearer: dearer(after), stillLeaks: longLook(after, intent, 4242).found,
    proven: g?.proven ?? null, promises: g?.promises.length ?? 0, orders: g?.orders ?? 0, bound: g?.bound ?? null, secondProgram: file ? check(JSON.parse(JSON.stringify(file))).ok : null, caught: r.caught?.length ?? 0,
    blanket: { rules: blanket.guards.length - store.guards.length, stillLoses: loses(blanket), dearer: dearer(blanket), stillLeaks: longLook(blanket, intent, 4242).found },
    ms: r.ms, after: formatStore(after),
  };
}
type Row = Awaited<ReturnType<typeof measure>>;

if (process.send) process.on('message', async (i: number) => { process.send!(await measure(all[i]!)); });
else {
  const rows: Row[] = [];
  const todo = all.map((_, i) => i);
  await Promise.all(Array.from({ length: Math.min(4, cpus().length) }, () => new Promise<void>((done, fail) => {
    const child = fork(new URL(import.meta.url), from ? [from] : []);
    const next = () => { const i = todo.shift(); if (i === undefined) { child.disconnect(); done(); } else child.send(i); };
    child.on('message', (row) => { rows.push(row as Row); console.log(`${rows.length} of ${all.length}: ${(row as Row).id} ${(row as Row).status}`); next(); });
    child.on('exit', (code) => { if (code) fail(new Error(`A worker stopped with code ${code}.`)); });
    next();
  })));
  rows.sort((a, b) => all.findIndex((x) => x.id === a.id) - all.findIndex((x) => x.id === b.id));
  writeFileSync(new URL(from ? './result-first-version.json' : './result.json', import.meta.url), `${JSON.stringify(rows, null, 1)}\n`);
}
