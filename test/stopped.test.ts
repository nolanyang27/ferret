import { expect, test } from 'vitest';
import { runFerret } from '../src/agents/run.ts';
import { stopped } from '../src/app/stopped.ts';
import type { RunEvent } from '../src/core/types.ts';
import { bootsSocks, store, wants } from './fixtures.ts';

const s = store({ rules: [bootsSocks] });
const all: RunEvent[] = [];
for await (const e of runFerret({ store: s, intent: wants, seed: 1, effort: 0.2 })) all.push(e);

test('stop ends the show even when the run behind it has already finished', () => {
  const cut = stopped(all, s, wants);
  const end = cut.at(-1)!;
  if (end.type !== 'run.finished') throw new Error('no ending');
  const tried = all.filter((e) => e.type === 'search.progress' && e.round === 0).at(-1);
  expect(end.report).toMatchObject({ status: 'stopped', patch: null, plansTried: tried?.type === 'search.progress' ? tried.tried : -1 });
  expect(end.report.storeAfter).toBe(s);
  // Short, so the screen reaches the end at once, and nothing it hasn't shown yet slips in.
  expect(cut.map((e) => e.type)).toEqual(['run.started', 'search.progress', 'run.finished']);
  expect(cut.map((e) => e.seq)).toEqual([0, 1, 2]);
});
test('stop works before the first event has arrived', () => {
  const cut = stopped([], s, wants);
  expect(cut).toHaveLength(1);
  expect(cut[0]).toMatchObject({ type: 'run.finished', report: { status: 'stopped', plansTried: 0 } });
});
