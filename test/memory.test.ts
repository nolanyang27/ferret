import { describe, expect, test } from 'vitest';
import { runFerret } from '../src/agents/run.ts';
import { learn, replay } from '../src/agents/memory.ts';
import type { MemoryEntry, Report } from '../src/core/types.ts';
import { big, bootsSocks, store, wants } from './fixtures.ts';

const report = async (s = store({ rules: [bootsSocks] }), memory: MemoryEntry[] = []) => {
  for await (const e of runFerret({ store: s, intent: wants, seed: 2, effort: 0.3, memory })) if (e.type === 'run.finished') return e.report as Report;
  throw new Error('no report');
};

describe('exploit memory', () => {
  test('names only the rules that stop each trick', async () => {
    const s = store({ rules: [bootsSocks, big] });
    const memory = learn([], await report(s), true, '2026-12-27');
    expect(memory.find((m) => m.id.endsWith('+bs'))!.closedBy).toEqual(['on return, take back "Boots bring socks" if it is no longer earned']);
  });
  test('keeps one entry for each leak, and records what closed it', async () => {
    const r = await report();
    const open = learn([], r, false, '2026-12-27');
    expect(open).toHaveLength(r.leaks.length);
    expect(open[0]).toMatchObject({ storeId: 't', amount: 1800, firstSeen: '2026-12-27', closedBy: null });
    const closed = learn(open, r, true, '2026-12-28');
    expect(closed).toHaveLength(r.leaks.length);
    expect(closed[0]).toMatchObject({ firstSeen: '2026-12-27', closedBy: r.patch!.text });
  });
  test('replays every old trick on the store as it is now', async () => {
    const s = store({ rules: [bootsSocks] });
    const r = await report(s);
    const memory = learn([], r, true, '2026-12-27');
    expect(replay(memory, s, wants).filter((x) => x.loses > 0)).toHaveLength(memory.length);
    expect(replay(memory, r.storeAfter, wants).filter((x) => x.loses > 0)).toHaveLength(0);
  });
  test('ignores other stores and survives products that are gone', async () => {
    const s = store({ rules: [bootsSocks] });
    const memory = learn([], await report(s), false, '2026-12-27');
    expect(replay(memory, { ...s, id: 'other' }, wants)).toEqual([]);
    expect(replay(memory, { ...s, products: s.products.slice(2) }, wants).every((x) => x.loses === 0)).toBe(true);
  });
  test('a leak that comes back is caught on the first try of the next run', async () => {
    const memory = learn([], await report(), true, '2026-12-27');
    const again = await report(store({ rules: [bootsSocks] }), memory);
    expect(again.leaks[0]!.foundBy).toBe('memory');
  });
});
