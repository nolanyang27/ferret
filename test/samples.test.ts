import { expect, test } from 'vitest';
import { runFerret } from '../src/agents/run.ts';
import { samples } from '../src/core/samples.ts';
import type { Report } from '../src/core/types.ts';

const expected: Record<string, Report['status']> = { trailhead: 'fixed', juniper: 'fixed', harbor: 'fixed', plainfield: 'no_leak', lastcall: 'needs_choice' };

test.each(samples.map((s) => [s.id, s] as const))('sample %s ends the way its blurb says', async (id, s) => {
  let report: Report | null = null;
  for await (const e of runFerret({ store: s.store, intent: s.intent, seed: 1 })) if (e.type === 'run.finished') report = e.report;
  expect(report!.status).toBe(expected[id]);
  expect(report!.normal.more).toBe(0);
  // A repair never makes the shown loss bigger: before and after are told on the same scale.
  expect(report!.worstAfter).toBeLessThanOrEqual(report!.worstBefore);
});
