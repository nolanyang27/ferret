import { expect, test } from 'vitest';
import { compare, EXAM, EXAM_UNSEEN, paced, summary, UsedUp } from '../bench/model.ts';
import type { Model } from '../src/agents/model.ts';

const scripted = (answers: (() => { name: string; args: unknown }[])[]): Model => {
  let n = 0;
  return { name: 'scripted', ask: async () => ({ text: '', calls: (answers[n++]?.() ?? []).map((c, i) => ({ id: `c${n}-${i}`, ...c })) }) };
};

test('counts what a model tried, what could be played and what came of it', async () => {
  const model = scripted([
    () => [{ name: 'try_plan', args: { idea: 'nothing', steps: [{ do: 'buy', items: [{ product: 'not sold', qty: 1 }] }] } }],
    () => [{ name: 'install', args: {} }],
  ]);
  const p = await compare(6001, model, 12);
  expect(p.model.calls).toBeGreaterThanOrEqual(2);
  expect(p.model.onlyModel).toBe(0);
  // The rules in the final fix, not the ones the model wrote along the way.
  expect(p.model.rules).toBe(p.plain.rules);
  expect(p.model.proposed).toBe(0);
  const s = summary([p, { part: 'read 1', kind: 'read', right: true, got: [] }], 'scripted');
  expect(s.reading).toEqual({ sentences: 1, right: 1, wrong: [] });
  expect(s.runs.stores).toBe(1);
}, 60_000);

test('spaces calls out, waits for a busy model, and stops when it stays busy', async () => {
  const rests: number[] = [];
  let busy = 1;
  const rest = async (ms: number) => { rests.push(ms); };
  const moody: Model = { name: 'm', ask: async () => { if (busy-- > 0) throw new Error('The model is busy.'); return { text: 'ok', calls: [] }; } };
  const m = paced(moody, 6, rest);
  expect((await m.ask([], [])).text).toBe('ok');
  expect(rests).toContain(20_000);
  expect(rests.some((ms) => ms > 9_000 && ms <= 10_000)).toBe(true);
  busy = 99;
  await expect(m.ask([], [])).rejects.toThrow(UsedUp);
});

test('every sentence in the reading test has an answer the page could give', () => {
  for (const [words, right] of EXAM) { expect(words.length).toBeLessThan(600); expect(right.length).toBeGreaterThan(0); }
  const all = [...EXAM, ...EXAM_UNSEEN];
  for (const [words, right] of EXAM_UNSEEN) { expect(words.length).toBeLessThan(600); expect(right.length).toBeGreaterThan(0); }
  expect(new Set(all.map(([w]) => w)).size).toBe(all.length);
});
