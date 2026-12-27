import { expect, test } from 'vitest';
import { compareNormal } from '../src/agents/cashier.ts';
import { runFerret } from '../src/agents/run.ts';
import { samples } from '../src/core/samples.ts';
import type { Report, RunEvent } from '../src/core/types.ts';

const expected: Record<string, Report['status']> = { trailhead: 'fixed', nightowl: 'fixed', juniper: 'fixed', harbor: 'fixed', plainfield: 'no_leak', lastcall: 'needs_choice' };

test.each(samples.map((s) => [s.id, s] as const))('sample %s ends the way its blurb says', async (id, s) => {
  let report: Report | null = null;
  let last: Extract<RunEvent, { type: 'search.progress' }> | null = null;
  for await (const e of runFerret({ store: s.store, intent: s.intent, seed: 1 })) {
    if (e.type === 'run.finished') report = e.report;
    if (e.type === 'search.progress') last = e;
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
  // A repair never makes the shown loss bigger: before and after are told on the same scale.
  expect(report!.worstAfter).toBeLessThanOrEqual(report!.worstBefore);
});
