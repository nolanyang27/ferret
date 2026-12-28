import { expect, test } from 'vitest';
import { check } from '../check/check.js';
import { compareNormal } from '../src/agents/cashier.ts';
import { runFerret } from '../src/agents/run.ts';
import { proofFile } from '../src/core/prove.ts';
import { samples } from '../src/core/samples.ts';
import { nose } from '../src/core/trained.ts';
import { Game } from '../src/inside/game.ts';
import type { Report, RunEvent } from '../src/core/types.ts';

const expected: Record<string, Report['status']> = { trailhead: 'fixed', mossgate: 'fixed', nightowl: 'fixed', juniper: 'fixed', harbor: 'fixed', plainfield: 'no_leak', lastcall: 'needs_choice' };

test.each(samples.map((s) => [s.id, s] as const))('sample %s ends the way its blurb says', async (id, s) => {
  let report: Report | null = null;
  const proofs: { proven: boolean; lost: number }[] = [];
  let last: Extract<RunEvent, { type: 'search.progress' }> | null = null;
  for await (const e of runFerret({ store: s.store, intent: s.intent, seed: 1 })) {
    if (e.type === 'run.finished') report = e.report;
    if (e.type === 'search.progress') last = e;
    if (e.type === 'tool.called' && e.proof) proofs.push(e.proof);
  }
  // "Fixed" and "no leak" mean the last long attack came back empty-handed.
  if (expected[id] !== 'needs_choice') expect(last!.leaking).toBe(0);
  expect(report!.status).toBe(expected[id]);
  expect(report!.normal.more).toBe(0);
  // A question put to the owner is never settled quietly by the rules on offer.
  const asked = report!.choice?.leak;
  // It is listed once, not again as a roundabout order that buys extra and sends it back.
  if (asked?.contradiction) expect(report!.leaks.filter((l) => l.promise === asked.promise && l.rules.join() === asked.rules.join())).toHaveLength(1);
  if (asked?.contradiction) expect(compareNormal(s.store, report!.storeAfter, [asked.plan]).same).toBe(1);
  // Each line of the proof says one amount, not two.
  const dollars = (x: string) => Math.round(Number(x.replace(/,/g, '')) * 100);
  for (const { trick, loses } of report!.proof?.needs ?? []) {
    const told = /for \$([\d,.]*\d) instead of \$([\d,.]*\d)/.exec(trick);
    if (told) expect(dollars(told[2]!) - dollars(told[1]!)).toBe(loses);
  }
  // Every sample ends with a proof, and the second program agrees with it.
  const { guarantee } = report!;
  expect(guarantee!.proven).toBe(true);
  expect(check(JSON.parse(JSON.stringify(proofFile(report!.storeAfter, s.intent, guarantee!)))).reasons).toEqual([]);
  if (id === 'mossgate') {
    // The attack thought it was done. The proof found a theft, and the next set of rules closed that too.
    expect(proofs[0]).toMatchObject({ proven: false, lost: 2970 });
    expect(proofs.at(-1)!.proven).toBe(true);
    expect(report!.caught![0]).toMatchObject({ foundBy: 'proof', amount: 2970 });
  }
  // Walking through the long game again ends on the same theft, or the screen would show another one than the run found.
  if (report!.heist) {
    const { wallet, steps, tries, seed, loss } = report!.heist.before;
    const it = new Game(s.store, s.intent, nose, { wallet, steps, tries, seed }).run();
    let end = it.next();
    while (!end.done) end = it.next();
    expect(end.value.loss).toBe(loss);
  }
  // A repair never makes the shown loss bigger: before and after are told on the same scale.
  expect(report!.worstAfter).toBeLessThanOrEqual(report!.worstBefore);
});
